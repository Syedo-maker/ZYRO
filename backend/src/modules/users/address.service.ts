import type { SavedAddress } from "@prisma/client";
import { prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { cityKey } from "../shipping/delivery";

/** More than anyone needs at checkout; the ones not used for longest make room. */
const MAX_ADDRESSES = 10;

export interface AddressInput {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state?: string | null;
  postalCode?: string | null;
  country: string;
}

const toView = ({ id, name, phone, line1, line2, city, state, postalCode, country }: SavedAddress) => ({ id, name, phone, line1, line2, city, state, postalCode, country });
const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const same = (a: AddressInput, b: AddressInput) => flat(a.line1) === flat(b.line1) && flat(a.line2 ?? "") === flat(b.line2 ?? "") && cityKey(a.city) === cityKey(b.city);

/** A signed-in shopper's own addresses. They belong to the person, not to a shop: a shop sees one only on an order. */
export const addressService = {
  /** Last used first. */
  async list(userId: string) {
    return (await prismaUnscoped.savedAddress.findMany({ where: { userId }, orderBy: { usedAt: "desc" }, take: MAX_ADDRESSES })).map(toView);
  },

  /** Keeps the address, or brings the one already kept up to date. */
  async remember(userId: string, input: AddressInput) {
    const kept = await prismaUnscoped.savedAddress.findMany({ where: { userId }, orderBy: { usedAt: "desc" } });
    const { name, phone, line1, city, country } = input;
    const data = { name, phone, line1, city, country, line2: input.line2 || null, state: input.state || null, postalCode: input.postalCode || null };
    const existing = kept.find((k) => same(k, input));
    if (existing) return void (await prismaUnscoped.savedAddress.update({ where: { id: existing.id }, data: { ...data, usedAt: new Date() } }));
    await prismaUnscoped.savedAddress.create({ data: { userId, ...data } });
    await prismaUnscoped.savedAddress.deleteMany({ where: { userId, id: { in: kept.slice(MAX_ADDRESSES - 1).map((k) => k.id) } } });
  },

  async remove(userId: string, id: string) {
    const { count } = await prismaUnscoped.savedAddress.deleteMany({ where: { id, userId } });
    if (count === 0) throw Errors.notFound("Address");
  },
};
