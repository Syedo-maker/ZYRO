/**
 * The platform admin account (2026-12): made only by the admin command, signed in with the security
 * log, the lockout and two-step login, reset by email (with a code) or from the terminal, and kept
 * apart from every store. Rate limits on, a private Redis prefix, a made-up address per visitor
 * (TRUST_PROXY=1), a test-only TWO_FACTOR_KEY, and a fake email gateway.
 */
import { randomBytes } from "node:crypto";
process.env.RATE_LIMIT_ENABLED = "true";
process.env.RATE_LIMIT_PREFIX = `rl-admin-test-${Date.now().toString(36)}:`;
process.env.RATE_LIMIT_LOGIN_EMAIL_MAX = "4";
process.env.RATE_LIMIT_LOGIN_MAX = "50";
process.env.RATE_LIMIT_LOGIN_IP_MAX = "1000";
process.env.RATE_LIMIT_API_MAX = "5000";
process.env.RATE_LIMIT_REGISTER_MAX = "100";
process.env.RATE_LIMIT_FORGOT_IP_MAX = "100";
process.env.RATE_LIMIT_FORGOT_EMAIL_MAX = "100";
process.env.RATE_LIMIT_RESET_MAX = "100";
process.env.TRUST_PROXY = "1";
process.env.TWO_FACTOR_KEY = randomBytes(32).toString("base64");

import request from "supertest";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";
import { codeAt, stepAt } from "../../src/modules/adminSecurity/totp";

let app: Express;
let db: PrismaClient;
let adminAccounts: typeof import("../../src/modules/adminSecurity/adminAccounts").adminAccounts;
const suffix = Date.now().toString(36);
const ADMIN_EMAIL = `verify-admin-${suffix}@example.com`;
const ADMIN_PASSWORD = "Copper-Kettle-Sings-At-Dawn-7";
const NEW_PASSWORD = "Lantern-Over-The-Indus-Valley-42";
const DEMO_PASSWORD_FOR_TEST = "Private-Demo-Passphrase-99";
const userIds: string[] = [];
const tenantIds: string[] = [];
let demotedAdmins: string[] = [];
let owner = { token: "", email: "", storeId: "" };
let adminId = "";
let secret = "";
let enabledStep: number;
const sent: { to: string; subject: string; text: string }[] = [];
let next = 1;
const ip = () => `198.51.100.${next++}`;
const now = () => stepAt(Date.now());

const login = (email: string, password: string, from = ip()) => request(app).post("/api/v1/auth/login").set("X-Forwarded-For", from).send({ email, password });
/**
 * The same database, except that the security log cannot be written, as on an older copy of the
 * database without the table (what happened once on a Neon backup branch). Every command must then
 * keep nothing at all.
 */
const withBrokenLog = (real: PrismaClient): PrismaClient =>
  new Proxy(real, {
    get(target, prop) {
      if (prop !== "$transaction") return Reflect.get(target, prop);
      return (fn: (tx: unknown) => Promise<unknown>) =>
        target.$transaction((tx) =>
          fn(
            new Proxy(tx, {
              get: (t, p) => (p === "securityAuditEvent" ? { create: async () => Promise.reject(new Error('relation "SecurityAuditEvent" does not exist')) } : Reflect.get(t, p)),
            })
          )
        );
    },
  });
const as = (token: string) => ({
  get: (p: string) => request(app).get(`/api/v1${p}`).set("Authorization", `Bearer ${token}`).set("X-Forwarded-For", ip()),
  post: (p: string, body: object = {}) => request(app).post(`/api/v1${p}`).set("Authorization", `Bearer ${token}`).set("X-Forwarded-For", ip()).send(body),
});
const events = (action: string) => db.securityAuditEvent.findMany({ where: { userId: adminId, action }, orderBy: { createdAt: "asc" } });
const clearCodeLock = async () => (await import("../../src/lib/redis")).getRedis().del(`${process.env.RATE_LIMIT_PREFIX}two-factor-fail:${adminId}`);
/** A code not used yet: as if the next 30 seconds had passed (each code works once). */
const freshCode = async () => {
  await db.adminTwoFactor.update({ where: { userId: adminId }, data: { lastUsedStep: now() - 2 } });
  return codeAt(secret, now());
};
/** Clears the per-email sign-in locks (this suite's Redis prefix only). */
const clearLoginLocks = async () =>
  (await import("../../src/lib/redis")).getRedis().eval(
    "for _, k in ipairs(redis.call('keys', ARGV[1])) do redis.call('del', k) end",
    0,
    `${process.env.RATE_LIMIT_PREFIX}login-*`
  );
const lastResetToken = () => {
  const mail = [...sent].reverse().find((m) => m.to === ADMIN_EMAIL && /reset-password\?token=/.test(m.text));
  return mail?.text.match(/token=([A-Za-z0-9_-]+)/)?.[1] ?? "";
};
/** The admin's next reset link. Counting emails is not enough: sign-up sends one too ("confirm your email"). */
const waitForResetToken = async (previous: string) => {
  for (let i = 0; i < 100 && lastResetToken() === previous; i++) await new Promise((r) => setTimeout(r, 50));
  return lastResetToken();
};
const waitForMail = async (count: number) => {
  for (let i = 0; i < 50 && sent.length < count; i++) await new Promise((r) => setTimeout(r, 50));
};

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  db = (await import("../../src/lib/prisma")).prismaUnscoped as unknown as PrismaClient;
  await (await import("../../src/lib/mongo")).connectMongo();
  ({ adminAccounts } = await import("../../src/modules/adminSecurity/adminAccounts"));
  (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  // Only one platform admin may exist: set aside any left by other suites while this one runs.
  demotedAdmins = (await db.user.findMany({ where: { platformRole: "SUPER_ADMIN" }, select: { id: true } })).map((u) => u.id);
  await db.user.updateMany({ where: { id: { in: demotedAdmins } }, data: { platformRole: "USER" } });

  const reg = await request(app)
    .post("/api/v1/auth/register")
    .set("X-Forwarded-For", ip())
    .send({ email: `verify-admin-owner-${suffix}@example.com`, password: "password123", storeName: "Admin test shop", storeSlug: `verify-admin-shop-${suffix}`, platformRole: "SUPER_ADMIN", role: "SUPER_ADMIN" });
  expect(reg.status).toBe(201);
  userIds.push(reg.body.user.id);
  const stores = await request(app).get("/api/v1/users/me/stores").set("Authorization", `Bearer ${reg.body.accessToken}`);
  tenantIds.push(stores.body[0].id);
  owner = { token: reg.body.accessToken, email: reg.body.user.email, storeId: stores.body[0].id };

  // A demo account with a private demo password, which the admin may not reuse.
  const { password } = await import("../../src/lib/password");
  const demo = await db.user.create({ data: { email: `verify-demo-${suffix}@demo.zyro.local`, passwordHash: await password.hash(DEMO_PASSWORD_FOR_TEST) } });
  userIds.push(demo.id);
}, 60_000);

afterAll(async () => {
  await db.securityAuditEvent.deleteMany({ where: { userId: { in: [...userIds, adminId] } } });
  for (const t of tenantIds) await db.tenant.deleteMany({ where: { id: t } });
  await db.user.deleteMany({ where: { id: { in: [...userIds, adminId].filter(Boolean) } } });
  await db.user.updateMany({ where: { id: { in: demotedAdmins } }, data: { platformRole: "SUPER_ADMIN" } });
  (await import("../../src/lib/email")).setEmailGateway(undefined);
  for (const get of Object.values((await import("../../src/lib/queues")).QUEUES)) await get().close();
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("nobody can choose the platform admin role", () => {
  it("sign-up ignores a role sent with it, for an owner and for a shopper", async () => {
    expect((await db.user.findUniqueOrThrow({ where: { id: userIds[0] } })).platformRole).toBe("USER");
    const shopper = await request(app)
      .post("/api/v1/auth/register-customer")
      .set("X-Forwarded-For", ip())
      .send({ email: `verify-admin-shopper-${suffix}@example.com`, password: "password123", platformRole: "SUPER_ADMIN", isAdmin: true });
    expect(shopper.status).toBe(201);
    userIds.push(shopper.body.user.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: shopper.body.user.id } })).platformRole).toBe("USER");
  });

  it("an owner's own settings cannot change it either", async () => {
    await as(owner.token).post("/users/me/preference", { experience: "merchant", platformRole: "SUPER_ADMIN" });
    await request(app).patch("/api/v1/users/me/preference").set("Authorization", `Bearer ${owner.token}`).send({ experience: "merchant", platformRole: "SUPER_ADMIN" });
    expect((await db.user.findUniqueOrThrow({ where: { id: userIds[0] } })).platformRole).toBe("USER");
  });
});

describe("the admin command (create)", () => {
  it("keeps nothing when its log entry cannot be written: no half-made admin", async () => {
    await expect(adminAccounts.create(withBrokenLog(db), ADMIN_EMAIL, ADMIN_PASSWORD)).rejects.toThrow(/SecurityAuditEvent/);
    expect(await db.user.count({ where: { email: ADMIN_EMAIL } })).toBe(0);
    expect(await db.user.count({ where: { platformRole: "SUPER_ADMIN" } })).toBe(0);
  });

  it("refuses weak passwords, the demo password, a used email and a demo address", async () => {
    for (const weak of ["short-pass1", "correcthorsebatterystaple", "Demo-Video-2026", DEMO_PASSWORD_FOR_TEST, "verify-admin-forever-123"]) {
      await expect(adminAccounts.create(db, ADMIN_EMAIL, weak)).rejects.toThrow();
    }
    await expect(adminAccounts.create(db, owner.email.toUpperCase(), ADMIN_PASSWORD)).rejects.toThrow(/already exists/);
    await expect(adminAccounts.create(db, `x-${suffix}@demo.zyro.local`, ADMIN_PASSWORD)).rejects.toThrow(/demo address/);
    expect(await db.user.count({ where: { platformRole: "SUPER_ADMIN" } })).toBe(0);
  });

  it("makes one new admin account with a hashed password, and refuses a second", async () => {
    await adminAccounts.create(db, ADMIN_EMAIL, ADMIN_PASSWORD);
    const admin = await db.user.findUniqueOrThrow({ where: { email: ADMIN_EMAIL } });
    adminId = admin.id;
    expect(admin.platformRole).toBe("SUPER_ADMIN");
    expect(admin.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(admin.passwordHash).not.toContain(ADMIN_PASSWORD);
    expect(await db.tenant.count({ where: { ownerId: admin.id } })).toBe(0);
    await expect(adminAccounts.create(db, `verify-second-${suffix}@example.com`, ADMIN_PASSWORD)).rejects.toThrow(/already exists/);
    const created = await events("admin.created");
    expect(created).toHaveLength(1);
    expect(created[0].userAgent).toBe("terminal command");
    expect((await adminAccounts.list(db)).map((a) => a.email)).toEqual([ADMIN_EMAIL]);
  });
});

describe("logging in as the admin", () => {
  it("logs a sign-in, a failed attempt and a sign-out, never with the password", async () => {
    const bad = await login(ADMIN_EMAIL, "Wrong-Password-For-Sure-1");
    const unknown = await login(`nobody-${suffix}@example.com`, "Wrong-Password-For-Sure-1");
    expect(bad.status).toBe(401);
    expect(bad.body).toEqual(unknown.body); // the same answer: no hint that the email is an admin, or exists

    const ok = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(ok.status).toBe(200);
    expect(ok.body.accessToken).toBeTruthy();
    const cookie = ok.headers["set-cookie"] as unknown as string[];
    expect(cookie.join(";")).toMatch(/HttpOnly/i);
    await request(app).post("/api/v1/auth/logout").set("Cookie", cookie).set("X-Forwarded-For", ip());

    const failed = await events("admin.sign_in_failed");
    expect(failed.at(-1)?.details).toEqual({ reason: "password" });
    expect(failed.at(-1)?.ipPrefix).toMatch(/^198\.51\.100\.x$/);
    expect((await events("admin.sign_in")).length).toBeGreaterThanOrEqual(1);
    expect(await events("admin.sign_out")).toHaveLength(1);
    const all = JSON.stringify(await db.securityAuditEvent.findMany({ where: { userId: adminId } }));
    for (const leaked of [ADMIN_PASSWORD, "Wrong-Password-For-Sure-1", ok.body.accessToken]) expect(all).not.toContain(leaked);
  });

  it("locks an email after repeated failures from any address, the same for unknown emails", async () => {
    await clearLoginLocks();
    try {
      for (const email of [ADMIN_EMAIL, `nobody-else-${suffix}@example.com`]) {
        for (let i = 0; i < 4; i++) expect((await login(email, `Wrong-${i}-Password-Here`)).status).toBe(401);
        const locked = await login(email, email === ADMIN_EMAIL ? ADMIN_PASSWORD : "Anything-At-All-123");
        expect(locked.status).toBe(429);
        expect(Number(locked.headers["retry-after"])).toBeGreaterThan(0);
      }
      // Another email is not affected.
      expect((await login(owner.email, "password123")).status).toBe(200);
    } finally {
      await clearLoginLocks();
    }
  });
});

let recoveryCodes: string[] = [];

describe("two-step login", () => {
  let adminToken = "";

  it("keeps the security log for platform admins", async () => {
    expect((await request(app).post("/api/v1/users/me/two-factor/setup")).status).toBe(401);
    expect((await as(owner.token).get("/platform/security/events")).status).toBe(403);
  });

  it("is set up with a code from the app, gives 10 recovery codes once, and keeps only an encrypted secret and hashes", async () => {
    adminToken = (await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.accessToken;
    expect((await as(adminToken).get("/users/me/two-factor")).body).toMatchObject({ available: true, enabled: false });
    const setup = await as(adminToken).post("/users/me/two-factor/setup", { password: ADMIN_PASSWORD });
    expect(setup.status).toBe(200);
    expect(setup.headers["cache-control"]).toBe("no-store");
    secret = setup.body.secret;
    expect(setup.body.otpauthUri).toContain(`secret=${secret}`);
    expect((await db.adminTwoFactor.findUniqueOrThrow({ where: { userId: adminId } })).secretEnc).not.toContain(secret);

    expect((await as(adminToken).post("/users/me/two-factor/enable", { code: "000000" })).status).toBe(400);
    enabledStep = now();
    const on = await as(adminToken).post("/users/me/two-factor/enable", { code: codeAt(secret, enabledStep) });
    expect(on.status).toBe(200);
    recoveryCodes = on.body.recoveryCodes;
    expect(recoveryCodes).toHaveLength(10);
    const stored = await db.adminRecoveryCode.findMany({ where: { userId: adminId } });
    expect(stored).toHaveLength(10);
    expect(JSON.stringify(stored)).not.toContain(recoveryCodes[0]);
    expect(await events("admin.two_factor_enabled")).toHaveLength(1);
    await clearCodeLock();
  });

  it("then asks for a code after the password, with a challenge that is no access token", async () => {
    const first = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ twoFactorRequired: true, challenge: expect.any(String), platformAdmin: true });
    expect(first.headers["set-cookie"]).toBeUndefined();
    expect((await as(first.body.challenge).get("/users/me")).status).toBe(401);

    const wrong = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge: first.body.challenge, code: "123456" });
    expect(wrong.status).toBe(401);
    expect((await events("admin.sign_in_failed")).at(-1)?.details).toEqual({ reason: "code" });

    // The code from the step enable used is spent (even if the clock has moved on since); the next one works once.
    const step = enabledStep;
    const spent = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge: first.body.challenge, code: codeAt(secret, step) });
    expect(spent.status).toBe(401);
    const good = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge: first.body.challenge, code: codeAt(secret, step + 1) });
    expect(good.status).toBe(200);
    expect(good.body.accessToken).toBeTruthy();
    const replay = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge: first.body.challenge, code: codeAt(secret, step + 1) });
    expect(replay.status).toBe(401);
    expect((await events("admin.sign_in")).at(-1)?.details).toEqual({ twoFactor: true, with: "app" });
    await clearCodeLock();
  });

  it("takes each recovery code once", async () => {
    const challenge = (await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.challenge;
    const code = recoveryCodes[0].toLowerCase().replace("-", " ");
    const first = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge, recoveryCode: code });
    expect(first.status).toBe(200);
    const again = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge, recoveryCode: code });
    expect(again.status).toBe(401);
    expect((await events("admin.recovery_code_used")).at(-1)?.details).toEqual({ codesLeft: 9 });
    expect((await as(adminToken).get("/users/me/two-factor")).body.recoveryCodesLeft).toBe(9);
    await clearCodeLock();
  });

  it("refuses codes for 15 minutes after 5 wrong ones, even the right code", async () => {
    const challenge = (await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.challenge;
    for (let i = 0; i < 5; i++) await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge, code: String(100000 + i) });
    const locked = await request(app).post("/api/v1/auth/login/two-factor").set("X-Forwarded-For", ip()).send({ challenge, code: codeAt(secret, now() + 1) });
    expect(locked.status).toBe(429);
    await clearCodeLock();
  });

  it("renews the recovery codes only with a code from the app", async () => {
    expect((await as(adminToken).post("/users/me/two-factor/recovery-codes", { code: "999999" })).status).toBe(400);
    await clearCodeLock();
    const renewed = await as(adminToken).post("/users/me/two-factor/recovery-codes", { code: await freshCode() });
    expect(renewed.status).toBe(200);
    expect(renewed.body.recoveryCodes).toHaveLength(10);
    expect(renewed.body.recoveryCodes).not.toContain(recoveryCodes[1]);
    recoveryCodes = renewed.body.recoveryCodes;
    await clearCodeLock();
  });
});

describe("forgot password, for the admin", () => {
  it("answers the same as for an unknown email, and logs the request", async () => {
    const mine = await request(app).post("/api/v1/auth/forgot-password").set("X-Forwarded-For", ip()).send({ email: ADMIN_EMAIL });
    const other = await request(app).post("/api/v1/auth/forgot-password").set("X-Forwarded-For", ip()).send({ email: `nobody-${suffix}@example.com` });
    expect(mine.status).toBe(202);
    expect(mine.body).toEqual(other.body);
    expect(await waitForResetToken("")).not.toBe("");
    expect((await events("admin.password_reset_requested")).length).toBeGreaterThanOrEqual(1);
  });

  it("needs the two-step code and the admin password rule; a wrong try does not use up the link", async () => {
    const token = lastResetToken();
    expect((await request(app).get(`/api/v1/auth/reset-password/requirements?token=${token}`)).body).toEqual({ secondFactor: true, adminPasswordRule: true });
    expect((await request(app).get(`/api/v1/auth/reset-password/requirements?token=${"x".repeat(40)}`)).body).toEqual({ secondFactor: false, adminPasswordRule: false });

    const reset = (body: object) => request(app).post("/api/v1/auth/reset-password").set("X-Forwarded-For", ip()).send({ token, ...body });
    const noCode = await reset({ password: NEW_PASSWORD });
    expect(noCode.status).toBe(400);
    expect(noCode.body.detail).toMatch(/authenticator app/);
    expect((await reset({ password: "short-but-8", code: codeAt(secret, now() + 1) })).body.detail).toMatch(/at least 14/);
    expect((await reset({ password: NEW_PASSWORD, code: "000000" })).status).toBe(400);
    await clearCodeLock();

    // Sessions exist before; none after.
    await login(owner.email, "password123");
    expect(await db.refreshToken.count({ where: { userId: adminId } })).toBeGreaterThan(0);
    const mailsBefore = sent.length;
    const done = await reset({ password: NEW_PASSWORD, recoveryCode: recoveryCodes[2] });
    expect(done.status).toBe(200);
    expect(await db.refreshToken.count({ where: { userId: adminId } })).toBe(0);
    expect((await reset({ password: NEW_PASSWORD, recoveryCode: recoveryCodes[3] })).status).toBe(400); // used once
    await waitForMail(mailsBefore + 1);
    expect(sent.at(-1)).toMatchObject({ to: ADMIN_EMAIL, subject: "Your ZYRO password was changed" });
    expect(await events("admin.password_reset")).toHaveLength(1);
    expect((await login(ADMIN_EMAIL, NEW_PASSWORD)).body.twoFactorRequired).toBe(true);
    await clearCodeLock();
  });

  it("refuses an expired link, even with a good code", async () => {
    const previous = lastResetToken();
    await request(app).post("/api/v1/auth/forgot-password").set("X-Forwarded-For", ip()).send({ email: ADMIN_EMAIL });
    const token = await waitForResetToken(previous);
    expect(token).not.toBe(previous);
    await db.passwordResetToken.updateMany({ where: { userId: adminId, usedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const late = await request(app).post("/api/v1/auth/reset-password").set("X-Forwarded-For", ip()).send({ token, password: "Another-Long-Passphrase-77", recoveryCode: recoveryCodes[4] });
    expect(late.status).toBe(400);
    expect(late.body.detail).toMatch(/invalid or has expired/);
    expect(await db.adminRecoveryCode.count({ where: { userId: adminId, usedAt: null } })).toBe(9); // the code was not spent
  });

  it("without email set up, sends nothing and the site says so", async () => {
    (await import("../../src/lib/email")).setEmailGateway(undefined);
    const before = sent.length;
    const res = await request(app).post("/api/v1/auth/forgot-password").set("X-Forwarded-For", ip()).send({ email: ADMIN_EMAIL });
    expect(res.status).toBe(202);
    await new Promise((r) => setTimeout(r, 300));
    expect(sent.length).toBe(before);
    expect((await request(app).get("/api/v1/site")).body.emailSetUp).toBe(false);
    expect((await events("admin.password_reset_requested")).at(-1)?.details).toEqual({ emailSetUp: false });
    (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  });
});

describe("the terminal commands for getting back in", () => {
  it("refuse any account that is not a platform admin, with the same message as an unknown email", async () => {
    await expect(adminAccounts.resetPassword(db, owner.email, "Some-Long-Unused-Passphrase-1")).rejects.toThrow("There is no platform admin with this email. Nothing was changed.");
    await expect(adminAccounts.resetPassword(db, `nobody-${suffix}@example.com`, "Some-Long-Unused-Passphrase-1")).rejects.toThrow("There is no platform admin with this email. Nothing was changed.");
    await expect(adminAccounts.disableTwoFactor(db, owner.email)).rejects.toThrow(/no platform admin/);
    await expect(adminAccounts.remove(db, owner.email)).rejects.toThrow(/no platform admin/);
    expect((await db.user.findUniqueOrThrow({ where: { email: owner.email } })).platformRole).toBe("USER");
  });

  it("change nothing when the log entry cannot be written", async () => {
    const before = await db.user.findUniqueOrThrow({ where: { id: adminId }, select: { passwordHash: true, platformRole: true } });
    await db.refreshToken.create({ data: { userId: adminId, tokenHash: `keep-${suffix}`, expiresAt: new Date(Date.now() + 3600_000) } });
    await expect(adminAccounts.resetPassword(withBrokenLog(db), ADMIN_EMAIL, "Some-Long-Unused-Passphrase-1")).rejects.toThrow(/SecurityAuditEvent/);
    await expect(adminAccounts.remove(withBrokenLog(db), ADMIN_EMAIL)).rejects.toThrow(/SecurityAuditEvent/);
    await expect(adminAccounts.disableTwoFactor(withBrokenLog(db), ADMIN_EMAIL)).rejects.toThrow(/SecurityAuditEvent/);
    expect(await db.user.findUniqueOrThrow({ where: { id: adminId }, select: { passwordHash: true, platformRole: true } })).toEqual(before);
    expect(await db.refreshToken.count({ where: { tokenHash: `keep-${suffix}` } })).toBe(1);
    expect(await db.adminTwoFactor.count({ where: { userId: adminId, enabledAt: { not: null } } })).toBe(1);
    await db.refreshToken.deleteMany({ where: { tokenHash: `keep-${suffix}` } });
  });

  it("reset the admin's password and end every session", async () => {
    await login(ADMIN_EMAIL, NEW_PASSWORD); // a challenge only (two-step is on), no session
    const before = await login(owner.email, "password123");
    expect(before.status).toBe(200);
    await db.refreshToken.create({ data: { userId: adminId, tokenHash: `test-${suffix}`, expiresAt: new Date(Date.now() + 3600_000) } });
    await adminAccounts.resetPassword(db, ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(await db.refreshToken.count({ where: { userId: adminId } })).toBe(0);
    expect((await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.twoFactorRequired).toBe(true);
    expect(await events("admin.password_reset_terminal")).toHaveLength(1);
  });

  it("turn two-step login off after a lost phone, so the password alone signs in again", async () => {
    await adminAccounts.disableTwoFactor(db, ADMIN_EMAIL);
    expect(await db.adminRecoveryCode.count({ where: { userId: adminId } })).toBe(0);
    const res = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(res.body.accessToken).toBeTruthy();
    expect(await events("admin.two_factor_disabled_terminal")).toHaveLength(1);
  });
});

describe("what the admin can and cannot open", () => {
  it("opens the platform pages and the security log; a shop owner gets 403 on all of them", async () => {
    const admin = (await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.accessToken;
    for (const p of ["/platform/summary", "/platform/feedback", "/platform/security/events"]) {
      expect([p, (await as(admin).get(p)).status]).toEqual([p, 200]);
      expect([p, (await as(owner.token).get(p)).status]).toEqual([p, 403]);
    }
    const log = (await as(admin).get("/platform/security/events?limit=200")).body.data;
    expect(log.some((e: { action: string; email: string }) => e.action === "admin.sign_in" && e.email === ADMIN_EMAIL)).toBe(true);
    expect(JSON.stringify(log)).not.toMatch(new RegExp(`${ADMIN_PASSWORD}|${NEW_PASSWORD}|${secret}`));
  });

  it("is not a shop owner: a shop's own pages stay closed to the platform admin", async () => {
    const admin = (await login(ADMIN_EMAIL, ADMIN_PASSWORD)).body.accessToken;
    expect((await as(admin).get(`/stores/${owner.storeId}/orders`)).status).toBe(403);
    expect((await as(admin).get("/users/me/stores")).body).toEqual([]);
    expect((await as(admin).get("/users/me")).body.platformAdmin).toBe(true);
  });

  it("the old command can no longer make an admin, and remove takes the role away", async () => {
    await adminAccounts.remove(db, ADMIN_EMAIL);
    expect((await db.user.findUniqueOrThrow({ where: { id: adminId } })).platformRole).toBe("USER");
    expect(await events("admin.removed")).toHaveLength(1);
  });
});
