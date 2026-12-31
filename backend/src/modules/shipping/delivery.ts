/**
 * Which delivery a shop offers for an address, and what it costs. Pure, so the checkout, the order and the
 * tests all ask the same question of the same rules:
 *
 * - An area that names the city comes before the areas that name none ("everywhere else").
 * - A shop with no areas at all delivers everywhere for free.
 * - A shop with areas, none of which covers the city, does not deliver there.
 */
export interface DeliveryArea {
  id: string;
  name: string;
  cities: string[];
  rateAmount: number;
  freeAbove: number | null;
  minDays: number | null;
  maxDays: number | null;
}

/** Short names people type for the larger cities. */
const SHORT: Record<string, string> = {
  lhr: "lahore", khi: "karachi", isb: "islamabad", islo: "islamabad", rwp: "rawalpindi", pindi: "rawalpindi", fsd: "faisalabad",
  psh: "peshawar", pesh: "peshawar", hyd: "hyderabad", grw: "gujranwala", mux: "multan",
};

/** "  D.G.  Khan" and "d g khan" are one city; so are "Lhr" and "Lahore". */
export function cityKey(city: string): string {
  const key = city.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/ (city|cantt|cantonment)$/, "");
  return SHORT[key] ?? key;
}

export function areasFor<T extends Pick<DeliveryArea, "cities">>(areas: T[], city: string): T[] {
  const key = cityKey(city);
  const named = areas.filter((a) => a.cities.some((c) => cityKey(c) === key));
  return named.length > 0 ? named : areas.filter((a) => a.cities.length === 0);
}

/** What it costs for goods worth this much, after any discount. */
export function deliveryCost(area: Pick<DeliveryArea, "rateAmount" | "freeAbove">, goods: number): number {
  return area.freeAbove !== null && goods >= area.freeAbove ? 0 : area.rateAmount;
}
