import { prismaUnscoped } from "../../lib/prisma";
import { tenantContext } from "../../lib/tenantContext";
import { Errors } from "../../errors/AppError";
import { orderInclude, toOrderView, toReturnRequestView } from "../orders/order.presenter";
import { returnRequestService } from "../returns/return.service";

const TOKEN = /^[0-9a-f]{64}$/;

/** The token names one order, and through it one store; everything after this runs inside that store. */
async function find(token: string) {
  const order = TOKEN.test(token) ? await prismaUnscoped.order.findUnique({ where: { trackingToken: token }, select: { id: true, tenantId: true } }) : null;
  if (!order) throw Errors.notFound("Order");
  return order;
}

export const trackingService = {
  /**
   * What anyone holding the link may see. A link gets forwarded, so it shows the name and city but never
   * the street, phone or email.
   */
  async get(token: string) {
    const { id, tenantId } = await find(token);
    const order = await prismaUnscoped.order.findFirstOrThrow({
      where: { id, tenantId },
      include: {
        ...orderInclude,
        returnRequests: { orderBy: { createdAt: "desc" } },
        paymentProofs: { orderBy: { createdAt: "desc" }, take: 1 },
        tenant: { select: { name: true, logoUrl: true, contactEmail: true, contactPhone: true, paymentSettings: true } },
      },
    });
    const view = toOrderView(order);
    const titleOf = (itemId: string) => order.items.find((i) => i.id === itemId)?.productTitleSnapshot ?? "";
    const method = view.payments[0]?.method ?? null;
    const bank = order.tenant.paymentSettings;
    const proof = order.paymentProofs[0];
    const awaitingTransfer = view.status === "pending" && method === "bank_transfer";
    return {
      storeId: tenantId,
      shop: { name: order.tenant.name, logoUrl: order.tenant.logoUrl, contactEmail: order.tenant.contactEmail, contactPhone: order.tenant.contactPhone },
      orderId: view.id,
      orderNumber: view.orderNumber,
      placedAt: view.createdAt,
      status: view.status,
      paymentStatus: view.paymentStatus,
      fulfilment: view.fulfilment,
      paymentMethod: method,
      name: view.shippingName,
      city: (order.shippingAddress as { city?: string | null } | null)?.city ?? null,
      items: view.items.map((i) => ({ id: i.id, title: i.productTitleSnapshot, quantity: i.quantity, lineTotal: i.lineTotal, returnable: view.channel === "online" ? i.refundableShipped : 0 })),
      subtotal: view.subtotal,
      discountAmount: view.discountAmount,
      shippingAmount: view.shippingAmount,
      taxAmount: view.taxAmount,
      taxIncluded: view.taxIncluded,
      deliveryMinDays: view.deliveryMinDays,
      deliveryMaxDays: view.deliveryMaxDays,
      total: view.total,
      refundedAmount: view.refundedAmount,
      currency: view.currency,
      shipments: view.shipments.filter((s) => s.status !== "cancelled"),
      returnRequests: order.returnRequests.map((r) => toReturnRequestView(r, titleOf)),
      /** Where to send the money, while a transfer is still owed. */
      payTo: awaitingTransfer && bank
        ? { bankName: bank.bankName, accountName: bank.bankAccountName, accountNumber: bank.bankAccountNumber, instructions: bank.bankInstructions }
        : null,
      receipt: awaitingTransfer ? { status: proof?.status ?? "none", reason: proof?.status === "rejected" ? proof.rejectionReason : null } : null,
    };
  },

  async requestReturn(token: string, input: { items: { orderItemId: string; quantity: number }[]; reason: string }) {
    const { id, tenantId } = await find(token);
    await tenantContext.run(tenantId, () => returnRequestService.request(tenantId, id, input));
    return this.get(token);
  },
};
