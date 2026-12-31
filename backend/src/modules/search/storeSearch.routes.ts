import { Router } from "express";
import { z } from "zod";
import { answer, parse } from "../../lib/http";
import { hasStorePermission } from "../../lib/permissions";
import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { Product, priceOf } from "../../models/Product.model";
import { customerAdminService } from "../customers/customer.admin.service";
import { orderSearch } from "../orders/order.management.service";

const schema = z.object({ q: z.string().trim().min(1).max(100) });
const EACH = 5;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Mounted at /stores/:storeId/search: the search box in the merchant's top bar. Staff find only what
 * they may open, so a cashier without the Orders permission gets products alone.
 */
export const storeSearchRouter = Router({ mergeParams: true });
storeSearchRouter.get(
  "/",
  requireAuth,
  withTenantContext,
  answer(async (req) => {
    const tenantId = req.params.storeId;
    const { q } = parse(schema, req.query);
    const [mayOrders, mayProducts, mayStock, maySell] = await Promise.all(
      (["ORDERS_WRITE", "PRODUCTS_WRITE", "INVENTORY_WRITE", "POS_SELL"] as const).map((p) => hasStorePermission(req.userId!, tenantId, p))
    );
    if (!mayOrders && !mayProducts && !mayStock && !maySell) throw Errors.forbidden();

    const text = new RegExp(escapeRegex(q), "i");
    const [orders, customers, products] = await Promise.all([
      mayOrders
        ? prisma.order.findMany({
            where: { tenantId, ...orderSearch(q) },
            orderBy: { createdAt: "desc" },
            take: EACH,
            select: { id: true, orderNumber: true, status: true, total: true, currency: true, createdAt: true, shippingName: true, customer: { select: { name: true } } },
          })
        : [],
      mayOrders ? customerAdminService.list(tenantId, { q, sort: "last_order", limit: EACH, offset: 0 }).then((r) => r.data) : [],
      Product.find({ storeId: tenantId, $or: [{ title: text }, { sku: text }, { "variants.sku": text }] }).sort({ updatedAt: -1 }).limit(EACH),
    ]);
    return {
      orders: orders.map((o) => ({ id: o.id, orderNumber: o.orderNumber, status: o.status.toLowerCase(), total: Number(o.total.toString()), currency: o.currency, customerName: o.customer?.name ?? o.shippingName, createdAt: o.createdAt })),
      customers: customers.map((c) => ({ id: c.id, name: c.name, email: c.email, phone: c.phone })),
      products: products.map((p) => ({ id: p._id.toString(), title: p.title, sku: p.sku ?? null, price: priceOf(p).sale, image: p.images?.[0] ?? null })),
    };
  })
);
