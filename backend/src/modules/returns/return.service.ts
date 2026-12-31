import type { Prisma, ReturnRequestStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { queueEmail, queueMerchantEmail } from "../messages/outbox.service";
import { recordEvent } from "../orders/order.events";
import { lockOrder } from "../orders/order.lock";
import { toReturnRequestView } from "../orders/order.presenter";
import { lineUnits } from "../orders/order.shipping";

/** Enough for someone who changes their mind; not enough to flood a shop. */
const MAX_REQUESTS_PER_ORDER = 5;

/**
 * Online returns. The shopper asks, the shop approves or declines, and once the goods are back the shop
 * refunds them from the order page, which closes the request. Approving moves no money and no stock.
 */
export const returnRequestService = {
  async request(tenantId: string, orderId: string, input: { items: { orderItemId: string; quantity: number }[]; reason: string }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      await lockOrder(tx, tenantId, orderId);
      const order = await tx.order.findFirstOrThrow({ where: { id: orderId, tenantId }, include: { items: true, shipments: { include: { items: true } }, returnRequests: true } });
      if (order.returnRequests.some((r) => r.openKey)) throw Errors.conflict("You already have a return open for this order");
      if (order.returnRequests.length >= MAX_REQUESTS_PER_ORDER) throw Errors.conflict("Contact the shop about this order");

      const wanted = new Map<string, number>();
      for (const i of input.items) wanted.set(i.orderItemId, (wanted.get(i.orderItemId) ?? 0) + i.quantity);
      for (const [id, quantity] of wanted) {
        const item = order.items.find((i) => i.id === id);
        if (!item) throw Errors.validation("One of the items is not part of this order");
        const left = lineUnits(item, order.shipments).returnable;
        if (quantity > left) throw Errors.conflict(left === 0 ? `${item.productTitleSnapshot} cannot be returned` : `Only ${left} of ${item.productTitleSnapshot} can be returned`);
      }
      const items = [...wanted].map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
      const created = await tx.returnRequest.create({ data: { tenantId, orderId, openKey: orderId, items: items as unknown as Prisma.InputJsonValue, reason: input.reason } });
      await recordEvent(tx, { tenantId, orderId, type: "return_requested", data: { reason: input.reason, items: items.map((i) => ({ title: order.items.find((x) => x.id === i.orderItemId)!.productTitleSnapshot, quantity: i.quantity })) } });
      await queueMerchantEmail(tx, { order, kind: "return_requested", dedupe: created.id, data: { returnRequestId: created.id } });
    });
  },

  async list(tenantId: string, q: { status?: string; limit: number; offset: number }) {
    const where: Prisma.ReturnRequestWhereInput = { tenantId, ...(q.status ? { status: q.status.toUpperCase() as ReturnRequestStatus } : {}) };
    const [rows, total] = await Promise.all([
      prisma.returnRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: q.offset,
        take: q.limit,
        include: { order: { select: { orderNumber: true, shippingName: true, items: { select: { id: true, productTitleSnapshot: true } } } } },
      }),
      prisma.returnRequest.count({ where }),
    ]);
    return {
      data: rows.map((r) => ({
        ...toReturnRequestView(r, (id) => r.order.items.find((i) => i.id === id)?.productTitleSnapshot ?? ""),
        orderId: r.orderId,
        orderNumber: r.order.orderNumber,
        customerName: r.order.shippingName,
      })),
      pagination: { total, limit: q.limit, offset: q.offset },
    };
  },

  /** An approved return can still be declined: goods that never came back, or came back broken. */
  async decide(tenantId: string, id: string, userId: string, input: { decision: "approve" | "decline"; reply?: string }) {
    const approve = input.decision === "approve";
    await prisma.$transaction(async (tx) => {
      const request = await tx.returnRequest.findFirst({ where: { id, tenantId }, include: { order: { include: { customer: true } } } });
      if (!request) throw Errors.notFound("Return request");
      const { count } = await tx.returnRequest.updateMany({
        where: { id, tenantId, status: { in: approve ? ["REQUESTED"] : ["REQUESTED", "APPROVED"] } },
        data: { status: approve ? "APPROVED" : "DECLINED", openKey: approve ? request.orderId : null, reply: input.reply || null, decidedByUserId: userId, decidedAt: new Date() },
      });
      if (count === 0) throw Errors.conflict("This return has already been decided");
      const type = approve ? "return_approved" : "return_declined";
      await recordEvent(tx, { tenantId, orderId: request.orderId, type, userId, data: input.reply ? { reply: input.reply } : undefined });
      await queueEmail(tx, { order: request.order, kind: type, dedupe: id, data: { returnRequestId: id } });
    });
    const row = await prisma.returnRequest.findFirstOrThrow({ where: { id, tenantId }, include: { order: { select: { items: true } } } });
    return toReturnRequestView(row, (itemId) => row.order.items.find((i) => i.id === itemId)?.productTitleSnapshot ?? "");
  },
};
