import type { ShippingZone } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import type { ShippingZoneInput } from "./shipping.validation";

const toView = (z: ShippingZone) => ({
  id: z.id,
  name: z.name,
  region: z.region,
  cities: z.cities,
  rateAmount: Number(z.rateAmount.toString()),
  freeAbove: z.freeAbove === null ? null : Number(z.freeAbove.toString()),
  minDays: z.minDays,
  maxDays: z.maxDays,
});

const toRow = (input: ShippingZoneInput) => ({
  name: input.name,
  ...(input.region === undefined ? {} : { region: input.region }),
  cities: input.cities,
  rateAmount: input.rateAmount.toFixed(2),
  freeAbove: input.freeAbove === null ? null : input.freeAbove.toFixed(2),
  minDays: input.minDays,
  maxDays: input.maxDays,
});

/**
 * The shop's delivery areas. Checkout copies the name, cost and days into the order, so editing or
 * deleting an area never changes an order that was already placed. Which area an address gets is
 * decided in delivery.ts.
 */
export const shippingService = {
  async list(tenantId: string) {
    const zones = await prisma.shippingZone.findMany({ where: { tenantId }, orderBy: { createdAt: "asc" } });
    return zones.map(toView);
  },

  async create(tenantId: string, input: ShippingZoneInput) {
    return toView(await prisma.shippingZone.create({ data: { tenantId, ...toRow(input) } }));
  },

  async update(tenantId: string, zoneId: string, input: ShippingZoneInput) {
    const { count } = await prisma.shippingZone.updateMany({ where: { id: zoneId, tenantId }, data: toRow(input) });
    if (count === 0) throw Errors.notFound("Shipping zone");
    const zone = await prisma.shippingZone.findFirst({ where: { id: zoneId, tenantId } });
    return toView(zone!);
  },

  async remove(tenantId: string, zoneId: string) {
    const { count } = await prisma.shippingZone.deleteMany({ where: { id: zoneId, tenantId } });
    if (count === 0) throw Errors.notFound("Shipping zone");
  },
};
