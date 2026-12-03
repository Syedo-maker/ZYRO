/**
 * The platform admin command (2026-12). The only way to make the platform admin, and the safety net
 * for getting back in. Run it yourself, in your own terminal window:
 *
 *   npm run admin -- create          make THE platform admin (a new account with no store)
 *   npm run admin -- reset-password  a new password for the platform admin (ends every session)
 *   npm run admin -- disable-2fa     two-step login off, after a lost phone (ends every session)
 *   npm run admin -- list            the platform admins (emails, whether two-step login is on)
 *   npm run admin -- remove          take the platform admin role away
 *
 * Which database: the DATABASE_URL already set in this terminal, or, if none is, the command asks for
 * the connection string at a hidden prompt. It shows only the database's host and name, and asks you
 * to confirm. It never loads a .env file, never prints the connection string, an email's password or
 * anything secret, and never reads answers from a pipe, a file or the command line.
 * See documentation/Platform_Admin.md.
 */
import { PrismaClient } from "@prisma/client";
import { adminAccounts, AdminCommandError, judgeAdminPassword } from "../src/modules/adminSecurity/adminAccounts";
import { ask, PromptCancelled } from "./lib/terminalPrompt";

const COMMANDS = ["create", "reset-password", "disable-2fa", "list", "remove"] as const;
type Command = (typeof COMMANDS)[number];

function where(url: string): string {
  try {
    const u = new URL(url);
    if (!/^postgres(ql)?:$/.test(u.protocol)) return "";
    return `${u.hostname}${u.port ? `:${u.port}` : ""} / ${u.pathname.replace(/^\//, "") || "(default database)"}`;
  } catch {
    return "";
  }
}

async function connect(): Promise<PrismaClient> {
  const fromTerminal = process.env.DATABASE_URL?.trim();
  const url = fromTerminal || (await ask("Paste the database connection string (nothing is shown while you paste), then press Enter: ", { hidden: true })).trim();
  const place = where(url);
  if (!place) throw new AdminCommandError("That is not a PostgreSQL connection string. Nothing was changed.");
  console.log(`\nDatabase: ${place}${fromTerminal ? " (from DATABASE_URL in this terminal)" : ""}`);
  const sure = await ask('Is this the database you mean? Type "yes" to go on: ');
  if (sure.trim().toLowerCase() !== "yes") throw new PromptCancelled("Stopped. Nothing was changed.");
  const db = new PrismaClient({ datasourceUrl: url });
  await db.$queryRaw`SELECT 1`;
  return db;
}

/** A new password, typed twice at hidden prompts, until it meets the admin rule (3 tries). */
async function newPassword(db: PrismaClient, email: string): Promise<string> {
  console.log("\nThe password: at least 14 characters, not a well-known or demo password, nothing from your email.");
  console.log("Nothing is shown while you type. A password manager's generated password is ideal.");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const first = await ask("New password: ", { hidden: true });
    const second = await ask("The same password again: ", { hidden: true });
    if (first !== second) {
      console.log("The two did not match. Try again.");
      continue;
    }
    const verdict = await judgeAdminPassword(db, email, first);
    if (verdict.ok) return first;
    for (const p of verdict.problems) console.log(`  - ${p}`);
  }
  throw new AdminCommandError("No password was set. Run the command again when you are ready.");
}

async function emailPrompt(): Promise<string> {
  const email = (await ask("Platform admin email: ")).trim();
  if (!email) throw new PromptCancelled("No email given. Nothing was changed.");
  return email;
}

async function run(command: Command, db: PrismaClient): Promise<void> {
  if (command === "list") {
    const admins = await adminAccounts.list(db);
    if (admins.length === 0) console.log("There is no platform admin on this database.");
    for (const a of admins) console.log(`${a.email}  (since ${a.createdAt.toISOString().slice(0, 10)}, two-step login ${a.twoFactor ? "on" : "off"})`);
    return;
  }
  if (command === "create") {
    const email = await emailPrompt();
    const again = (await ask("The same email again: ")).trim();
    if (again.toLowerCase() !== email.toLowerCase()) throw new AdminCommandError("The two emails did not match. Nothing was changed.");
    const password = await newPassword(db, email);
    const made = await adminAccounts.create(db, email, password);
    console.log(`\nDone: ${made.email} is the platform admin. Sign in on the site, then open Platform > Security to turn on two-step login.`);
    return;
  }
  if (command === "reset-password") {
    const email = await emailPrompt();
    const password = await newPassword(db, email);
    const done = await adminAccounts.resetPassword(db, email, password);
    console.log(`\nDone: the password of ${done.email} is changed, and every session is signed out.`);
    return;
  }
  if (command === "disable-2fa") {
    const email = await emailPrompt();
    const sure = await ask(`Turn two-step login off for ${email} and sign out every session? Type "yes": `);
    if (sure.trim().toLowerCase() !== "yes") throw new PromptCancelled("Stopped. Nothing was changed.");
    const done = await adminAccounts.disableTwoFactor(db, email);
    console.log(`\nDone: two-step login is ${done.wasOn ? "now off" : "was already off"} for ${done.email}. Sign in, then set it up again under Platform > Security.`);
    return;
  }
  const email = await emailPrompt();
  const sure = await ask(`Take the platform admin role away from ${email}? Type "yes": `);
  if (sure.trim().toLowerCase() !== "yes") throw new PromptCancelled("Stopped. Nothing was changed.");
  const done = await adminAccounts.remove(db, email);
  console.log(`\nDone: ${done.email} is no longer a platform admin. Its sessions are signed out.`);
}

async function main() {
  const command = process.argv[2] as Command | undefined;
  if (!command || !COMMANDS.includes(command) || process.argv.length > 3) {
    console.error(`Usage: npm run admin -- <${COMMANDS.join(" | ")}>\nEmails and passwords are asked for at prompts, never given on the command line.`);
    process.exit(1);
  }
  let db: PrismaClient | undefined;
  try {
    db = await connect();
    await run(command, db);
  } catch (err) {
    // Only our own plain messages are shown: a database error could quote what was sent to it.
    if (err instanceof AdminCommandError || err instanceof PromptCancelled) console.error(`\n${err.message}`);
    else console.error("\nSomething went wrong (could not reach the database, or it refused the change). Nothing secret was printed. Check the connection string and try again.");
    process.exitCode = 1;
  } finally {
    await db?.$disconnect();
  }
}

void main();
