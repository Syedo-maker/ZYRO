import { FOR_SALE, Product, sellablesOf, type ProductDocument } from "../../models/Product.model";
import type { HydratedDocument } from "mongoose";
import { prisma, PrismaTx } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { inventoryService } from "../inventory/inventory.service";
import { taxOf } from "../commerce/pricing.service";
import { shiftService } from "./shift.service";
import { customerService, phoneKeyOf } from "../customers/customer.service";
import type { CustomerInput } from "./pos.validation";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toCustomerView = (c: { id: string; name: string | null; email: string | null; phone: string | null }) => ({
  id: c.id,
  name: c.name,
  email: c.email,
  phone: c.phone,
});

/** Products a register keeps for when the internet drops. A larger catalogue keeps its first ones, by name. */
const MAX_OFFLINE = 5000;

/** A product as the register shows it. `code` is what was scanned. */
function toPosProduct(d: HydratedDocument<ProductDocument>, stock: Map<string, number>, code?: string) {
  const sold = sellablesOf(d);
  const variants = d.variants.length
    ? sold.map((s) => ({ id: s.variantId, title: s.variantTitle!, price: s.unitPrice, sku: s.sku, image: s.image, stock: stock.get(s.variantId) ?? 0 }))
    : [];
  return {
    id: d._id.toString(),
    title: d.title,
    /** The lowest, when the options have different prices. */
    price: Math.min(...sold.map((s) => s.unitPrice)),
    taxable: d.taxable !== false,
    sku: d.sku ?? null,
    category: d.category,
    image: d.images[0] ?? null,
    stock: sold.reduce((n, s) => n + (stock.get(s.variantId) ?? 0), 0),
    variants,
    variantId: code ? (variants.find((v) => v.sku === code)?.id ?? null) : null,
  };
}

/** Product and customer lookup for the register. */
export const posCatalogService = {
  /**
   * Finds products by what a cashier has: a SKU, scanned or typed (exact), or part of a
   * title. A product with options is one result with its `variants`; a SKU that belongs to one of them
   * is returned as `variantId`, so a scan adds exactly that. Returns on-hand stock at the register's location so it can warn before
   * the customer is at the counter with something that is not there.
   */
  async searchProducts(tenantId: string, query: { q?: string; code?: string; limit: number; locationId?: string }) {
    const filter: Record<string, unknown> = { storeId: tenantId, ...FOR_SALE };
    if (query.code) {
      filter.$or = [{ sku: query.code }, { "variants.sku": query.code }];
    } else if (query.q) {
      const pattern = new RegExp(escapeRegex(query.q), "i");
      filter.$or = [{ title: pattern }, { sku: pattern }, { "variants.sku": pattern }];
    }

    const docs = await Product.find(filter).sort({ title: 1 }).limit(query.limit);
    const locationId = await shiftService.locationOf(prisma, tenantId, query.locationId);
    const stock = await inventoryService.getVariantTotals(prisma, tenantId, docs.flatMap((d) => sellablesOf(d).map((s) => s.variantId)), locationId);
    return docs.map((d) => toPosProduct(d, stock, query.code));
  },

  /**
   * Everything a register needs to go on selling for cash without the internet: what is for sale here, how the
   * shop's tax works, and the discounts that apply by themselves and need nothing but the cart to decide.
   */
  async offline(tenantId: string, at?: string) {
    const locationId = await shiftService.locationOf(prisma, tenantId, at);
    const [tenant, docs, levels, discounts] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId } }),
      Product.find({ storeId: tenantId, ...FOR_SALE }).sort({ title: 1 }).limit(MAX_OFFLINE + 1),
      prisma.inventoryLevel.findMany({ where: { tenantId, locationId }, select: { variantId: true, quantity: true } }),
      prisma.discountCode.findMany({ where: { tenantId, automatic: true, active: true, type: { not: "FREE_SHIPPING" }, oncePerCustomer: false }, orderBy: { createdAt: "asc" } }),
    ]);
    if (!tenant) throw Errors.notFound("Store");
    const stock = new Map(levels.map((l) => [l.variantId, l.quantity]));
    const tax = taxOf(tenant);
    return {
      savedAt: new Date(),
      locationId,
      taxRate: tax.taxRatePercent,
      taxIncluded: tax.taxIncluded ?? false,
      complete: docs.length <= MAX_OFFLINE,
      products: docs.slice(0, MAX_OFFLINE).map((d) => toPosProduct(d, stock)),
      discounts: discounts.map((d) => ({
        id: d.id,
        name: d.code,
        type: d.type.toLowerCase(),
        value: Number(d.value),
        minSubtotal: d.minSubtotal === null ? null : Number(d.minSubtotal),
        startsAt: d.startsAt,
        expiresAt: d.expiresAt,
        buyQuantity: d.buyQuantity,
        getQuantity: d.getQuantity,
        productIds: d.productIds,
      })),
    };
  },

  async searchCustomers(tenantId: string, q?: string) {
    const rows = await prisma.customer.findMany({
      where: {
        tenantId,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
                { phone: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return rows.map(toCustomerView);
  },

  /** Finds the customer with this email or creates one; without an email, always creates. */
  async upsertCustomer(db: PrismaTx | typeof prisma, tenantId: string, input: CustomerInput) {
    if (!input.name && !input.email && !input.phone) throw Errors.validation("Enter a name, email or phone for the customer");
    const tx = db as PrismaTx;
    let id: string | undefined;
    if (input.email) {
      id = await customerService.findOrCreate(tx, { tenantId, email: input.email, name: input.name, phone: input.phone });
    } else {
      id = (await tx.customer.create({ data: { tenantId, name: input.name, phone: input.phone, phoneKey: phoneKeyOf(input.phone) } })).id;
    }
    const row = await tx.customer.findFirst({ where: { id, tenantId } });
    return toCustomerView(row!);
  },

  async requireCustomer(db: PrismaTx | typeof prisma, tenantId: string, customerId: string) {
    const row = await db.customer.findFirst({ where: { id: customerId, tenantId } });
    if (!row) throw Errors.notFound("Customer");
    return toCustomerView(row);
  },
};
