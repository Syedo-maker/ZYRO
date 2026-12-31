import type { Prisma } from "@prisma/client";
import { PrismaTx } from "../../lib/prisma";

/** The last 10 digits, so 0300 1234567, +92 300 1234567 and 0092 300 1234567 are one number. */
export function phoneKeyOf(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length < 8 ? null : digits.slice(-10);
}

/**
 * Customers are per business (tenant-scoped), so each store sees only its own. A shopper
 * with a ZYRO account is linked through userId; a guest or POS walk-in is matched by email.
 *
 * A signed-in shopper is matched only by their own account's email, never by the email they type
 * at checkout: typing someone else's address used to attach that person's customer record, and with
 * it their whole order history, to the shopper's account (audit 2026-11). For the same reason an account
 * whose email is not confirmed gets a record of its own, with no email on it: anyone can sign up with
 * someone else's. Confirming the email joins the two (claimCustomerRecords).
 *
 * Most cash orders come with a phone number and no email, so a guest without a match by email is matched
 * by phone, but only to a customer who has no account: a mistyped digit must never put one person's
 * order in another's "My orders".
 */
export const customerService = {
  async findOrCreate(
    tx: PrismaTx,
    args: { tenantId: string; userId?: string; email?: string; name?: string; phone?: string }
  ): Promise<string | undefined> {
    const { tenantId, userId, name, phone } = args;
    let email = args.email?.trim().toLowerCase() || undefined;
    const phoneKey = phoneKeyOf(phone);
    if (!userId && !email && !phoneKey) return undefined;

    if (userId) {
      const byUser = await tx.customer.findFirst({ where: { tenantId, userId } });
      if (byUser) {
        await fillBlanks(tx, tenantId, byUser, { name, phone });
        return byUser.id;
      }
      const account = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
      email = account?.email.trim().toLowerCase() || undefined;
      const taken = email ? await tx.customer.findFirst({ where: { tenantId, email } }) : null;
      if (taken && !taken.userId && account?.emailVerifiedAt) {
        // A guest who later signed up: attach the account to the existing customer.
        await tx.customer.updateMany({ where: { id: taken.id, tenantId }, data: { userId } });
        await fillBlanks(tx, tenantId, taken, { name, phone });
        return taken.id;
      }
      if (taken) email = undefined;
    } else if (email) {
      const byEmail = await tx.customer.findFirst({ where: { tenantId, email }, include: { user: { select: { emailVerifiedAt: true } } } });
      if (byEmail && (!byEmail.userId || byEmail.user?.emailVerifiedAt)) {
        await fillBlanks(tx, tenantId, byEmail, { name, phone });
        return byEmail.id;
      }
      // An account that has not confirmed this email must not receive a guest's order: the email moves to
      // the guest's own record.
      if (byEmail) await tx.customer.updateMany({ where: { id: byEmail.id, tenantId }, data: { email: null } });
    }

    if (!userId && phoneKey) {
      // One at a time for this number, so two orders in the same second do not make two customers.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer:${tenantId}:${phoneKey}`}))`;
      const byPhone = await tx.customer.findFirst({
        where: { tenantId, phoneKey, userId: null, ...(email ? { email: null } : {}) },
        orderBy: { createdAt: "asc" },
      });
      if (byPhone) {
        await fillBlanks(tx, tenantId, byPhone, { name, phone, email });
        return byPhone.id;
      }
    }

    const created = await tx.customer.create({ data: { tenantId, userId, email, name, phone, phoneKey } });
    return created.id;
  },

  /**
   * They ticked "Email me offers". Anyone can type an address, so a guest's tick never undoes an
   * unsubscribe; someone logged in to the account can.
   */
  async agreeToOffers(tx: PrismaTx, tenantId: string, customerId: string, loggedIn: boolean): Promise<void> {
    const { count } = await tx.customer.updateMany({
      where: { id: customerId, tenantId, email: { not: null }, ...(loggedIn ? {} : { offersStoppedAt: null }) },
      data: { offersAgreedAt: new Date(), offersStoppedAt: null },
    });
    if (count === 0 || !loggedIn) return;
    const customer = await tx.customer.findFirst({ where: { id: customerId, tenantId }, select: { userId: true } });
    if (customer?.userId) await tx.emailOptOut.deleteMany({ where: { tenantId, userId: customer.userId } });
  },
};

/**
 * The account has shown that this email is theirs: in every shop, what they bought with it as a guest joins
 * their account. Where they already have a record of their own there, the older guest one (which may hold
 * the shop's note and tags) takes over its orders.
 */
export async function claimCustomerRecords(tx: Prisma.TransactionClient, userId: string, rawEmail: string): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  const [own, found] = await Promise.all([tx.customer.findMany({ where: { userId } }), tx.customer.findMany({ where: { email } })]);
  for (const guest of found) {
    if (guest.userId === userId) continue;
    if (guest.userId) {
      // An account that used this email before, or typed it without ever confirming it.
      await tx.customer.update({ where: { id: guest.id }, data: { email: null } });
      continue;
    }
    const mine = own.find((c) => c.tenantId === guest.tenantId);
    if (mine) {
      const moved = { where: { tenantId: guest.tenantId, customerId: mine.id }, data: { customerId: guest.id } };
      await tx.order.updateMany(moved);
      await tx.draftOrder.updateMany(moved);
      await tx.heldSale.updateMany(moved);
      await tx.customer.delete({ where: { id: mine.id } });
    }
    await tx.customer.update({
      where: { id: guest.id },
      data: {
        userId,
        ...(mine
          ? {
              name: guest.name ?? mine.name,
              phone: guest.phone ?? mine.phone,
              phoneKey: guest.phoneKey ?? mine.phoneKey,
              note: [guest.note, mine.note].filter(Boolean).join("\n") || null,
              tags: [...new Set([...guest.tags, ...mine.tags])],
              offersAgreedAt: guest.offersAgreedAt ?? mine.offersAgreedAt,
              offersStoppedAt: guest.offersStoppedAt ?? mine.offersStoppedAt,
            }
          : {}),
      },
    });
  }
  await tx.customer.updateMany({ where: { userId, OR: [{ email: null }, { email: { not: email } }] }, data: { email } });
}

/** Adds what was missing from a customer's record; what is already there stays. */
async function fillBlanks(
  tx: PrismaTx,
  tenantId: string,
  row: { id: string; name: string | null; phone: string | null; email: string | null },
  given: { name?: string; phone?: string; email?: string }
) {
  const data = {
    ...(!row.name && given.name ? { name: given.name } : {}),
    ...(!row.phone && given.phone ? { phone: given.phone, phoneKey: phoneKeyOf(given.phone) } : {}),
    ...(!row.email && given.email ? { email: given.email } : {}),
  };
  if (Object.keys(data).length > 0) await tx.customer.updateMany({ where: { id: row.id, tenantId }, data });
}
