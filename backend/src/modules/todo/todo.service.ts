import { prisma } from "../../lib/prisma";
import { Product } from "../../models/Product.model";
import { shippable } from "../orders/order.shippable";
import { lowStockItems } from "../insights/insights.service";

/** How many running-out products Home lists; `lowStock.total` says how many there are. */
const LOW_STOCK_SHOWN = 5;

/**
 * What is waiting for the merchant right now, for the dashboard's Home page. Counts only, so Home is
 * right for a store of any size and never works a number out from the first page of a list.
 */
export const todoService = {
  async get(tenantId: string) {
    const [toShip, transfersToCheck, cashToCollect, returnsToAnswer, products, low] = await Promise.all([
      // The same orders as the "To ship" tab.
      prisma.order.count({ where: { tenantId, ...shippable } }),
      prisma.paymentProof.count({ where: { tenantId, status: "pending" } }),
      // The same orders as the Payments page's cash list (cod.service.ts, pending).
      prisma.order.count({ where: { tenantId, status: "PENDING", payments: { some: { method: "COD", status: "PENDING" } } } }),
      prisma.returnRequest.count({ where: { tenantId, status: "REQUESTED" } }),
      Product.countDocuments({ storeId: tenantId }),
      lowStockItems(tenantId),
    ]);
    return {
      toShip,
      transfersToCheck,
      cashToCollect,
      returnsToAnswer,
      products,
      lowStock: {
        total: low.length,
        items: low.slice(0, LOW_STOCK_SHOWN).map(({ productId, variantId, title, quantity, daysOfSupply }) => ({ productId, variantId, title, quantity, daysOfSupply })),
      },
    };
  },
};
