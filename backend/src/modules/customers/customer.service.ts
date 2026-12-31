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
 * it their whole order history, to the shopper's account (audit 2026-11).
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
      const account = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
      email = account?.email.trim().toLowerCase() || undefined;
    }

    if (email) {
      const byEmail = await tx.customer.findFirst({ where: { tenantId, email } });
      if (byEmail) {
        // A guest who later signs up: attach the account to the existing customer.
        if (userId && !byEmail.userId) {
          await tx.customer.updateMany({ where: { id: byEmail.id, tenantId }, data: { userId } });
        }
        await fillBlanks(tx, tenantId, byEmail, { name, phone });
        return byEmail.id;
      }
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
};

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
