import type { Prisma } from "@prisma/client";

/** An order may be shipped once it is paid, or before that when the courier collects the cash. */
export const shippable = {
  channel: "ONLINE",
  fulfilment: { in: ["UNSHIPPED", "PARTIAL"] },
  OR: [{ status: "PAID" }, { status: "PENDING", payments: { some: { method: "COD", status: "PENDING" } } }],
} satisfies Prisma.OrderWhereInput;
