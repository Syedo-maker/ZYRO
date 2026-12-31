import type { Prisma } from "@prisma/client";
import { shippable } from "./order.shippable";

/** The merchant's order tabs that look at both payment and shipping. The rest filter on `status` alone. */
export const ORDER_VIEWS = ["to_ship", "unpaid", "shipped"] as const;

export const VIEW_WHERE: Record<(typeof ORDER_VIEWS)[number], Prisma.OrderWhereInput> = {
  // Paid, or cash the courier will collect, with something still in the shop.
  to_ship: shippable,
  unpaid: { status: "PENDING" },
  // Everything left the shop, including cash orders whose money has not come back yet.
  shipped: { OR: [{ status: "FULFILLED" }, { status: "PENDING", fulfilment: { in: ["SHIPPED", "DELIVERED"] } }] },
};
