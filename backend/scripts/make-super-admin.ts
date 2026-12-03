/**
 * The old platform admin command (before 2026-12). It can no longer make anyone a platform admin: that
 * is done only by `npm run admin -- create`, which makes a new account with a strong password typed at
 * a hidden prompt (scripts/platform-admin.ts). This one is kept for the two things that stay safe:
 *   npx tsx scripts/make-super-admin.ts --list                         who is a platform admin
 *   npx tsx scripts/make-super-admin.ts someone@example.com --remove   take the role away
 */
import { prismaUnscoped } from "../src/lib/prisma";

async function main() {
  const [first, flag] = process.argv.slice(2);
  if (first === "--list") {
    const admins = await prismaUnscoped.user.findMany({ where: { platformRole: "SUPER_ADMIN" }, select: { email: true } });
    console.log(admins.length ? admins.map((a) => a.email).join("\n") : "There is no platform admin.");
    return 0;
  }
  if (!first || flag !== "--remove") {
    console.error("This command can no longer make a platform admin. Use: npm run admin -- create\nIt can still list admins (--list) or take the role away: <email> --remove");
    return 1;
  }
  const result = await prismaUnscoped.user.updateMany({ where: { email: first, platformRole: "SUPER_ADMIN" }, data: { platformRole: "USER" } });
  if (result.count > 0) await prismaUnscoped.refreshToken.deleteMany({ where: { user: { email: first } } });
  console.log(result.count === 0 ? `No platform admin with the email ${first}` : `${first} is no longer a platform admin, and is signed out everywhere`);
  return result.count === 0 ? 1 : 0;
}

main()
  .then(async (code) => {
    await prismaUnscoped.$disconnect();
    process.exit(code);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
