import type { DiscountCode } from "@prisma/client";
import { formatPrice } from "../../lib/currencies";

export type Offer = Pick<DiscountCode, "type" | "value" | "buyQuantity" | "getQuantity">;

/** "10% off", "Rs 500 off", "Free delivery", "Buy 2, get 1 free". */
export function offerText(d: Offer, currency: string): string {
  if (d.type === "FREE_SHIPPING") return "Free delivery";
  if (d.type === "BUY_X_GET_Y") return `Buy ${d.buyQuantity}, get ${d.getQuantity} free`;
  return d.type === "PERCENTAGE" ? `${Number(d.value)}% off` : `${formatPrice(Number(d.value), currency)} off`;
}
