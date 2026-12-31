import { prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { Errors } from "../../errors/AppError";
import { eraseCustomer, exportCustomer } from "../privacy/dataLifecycle.service";

/** Someone's own data, across every shop: a copy of it, and deleting the account. */
export const accountDataService = {
  async read(userId: string) {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    return exportCustomer(user.email, user.emailVerifiedAt !== null);
  },

  async remove(userId: string, password: string): Promise<void> {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, emailVerifiedAt: true, passwordHash: true, platformRole: true } });
    if (!(await passwordLib.verify(password, user.passwordHash))) throw Errors.validation("That is not your password.");
    if (user.platformRole === "SUPER_ADMIN") throw Errors.forbidden("A platform admin account is removed from the terminal.");
    const shop = await prismaUnscoped.tenant.findFirst({ where: { ownerId: userId }, select: { name: true } });
    if (shop) throw Errors.conflict(`You own ${shop.name}. Delete the shop first, in its settings.`);
    await prismaUnscoped.staffMember.deleteMany({ where: { userId } });
    await eraseCustomer(user.email, user.emailVerifiedAt !== null);
  },
};
