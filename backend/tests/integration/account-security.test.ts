/**
 * Two-step login for a shop owner, and the devices an account is logged in on (launch plan, phase 8).
 */
import { randomBytes } from "node:crypto";
process.env.TWO_FACTOR_KEY = randomBytes(32).toString("base64");

import request from "supertest";
import type { Express } from "express";
import type { PrismaClient } from "@prisma/client";
import { codeAt, stepAt } from "../../src/modules/adminSecurity/totp";

let app: Express;
let db: PrismaClient;
const suffix = Date.now().toString(36);
const EMAIL = `verify-devices-${suffix}@example.com`;
const PASSWORD = "password123";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0.0.0 Safari/537.36";
const sent: { to: string; subject: string }[] = [];
let userId = "";

interface Device { token: string; cookie: string }
const deviceOf = (res: request.Response): Device => ({ token: res.body.accessToken, cookie: String(res.headers["set-cookie"]).split(";")[0] });
const login = (agent = LAPTOP) => request(app).post("/api/v1/auth/login").set("User-Agent", agent).send({ email: EMAIL, password: PASSWORD });
const call = (d: Device, method: "get" | "post" | "delete", path: string, body?: object) => {
  const r = request(app)[method](`/api/v1${path}`).set("Authorization", `Bearer ${d.token}`).set("Cookie", d.cookie);
  return body ? r.send(body) : r;
};
const refresh = (d: Device) => request(app).post("/api/v1/auth/refresh").set("Cookie", d.cookie).set("User-Agent", LAPTOP);

let laptop: Device;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  db = (await import("../../src/lib/prisma")).prismaUnscoped as unknown as PrismaClient;
  (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  const reg = await request(app).post("/api/v1/auth/register").set("User-Agent", LAPTOP).send({ email: EMAIL, password: PASSWORD, storeName: "Devices shop", storeSlug: `verify-devices-${suffix}` });
  expect(reg.status).toBe(201);
  laptop = deviceOf(reg);
  userId = reg.body.user.id;
});

afterAll(async () => {
  await db.tenant.deleteMany({ where: { ownerId: userId } });
  await db.securityAuditEvent.deleteMany({ where: { userId } });
  await db.user.deleteMany({ where: { id: userId } });
  await db.$disconnect();
});

describe("the devices of an account", () => {
  it("lists each log-in once, this one first, and keeps it when its token is renewed", async () => {
    const phone = deviceOf(await login(PHONE));
    const before = (await call(laptop, "get", "/auth/sessions")).body;
    expect(before).toHaveLength(2);
    expect(before[0]).toMatchObject({ current: true, userAgent: LAPTOP });
    expect(before[1]).toMatchObject({ current: false, userAgent: PHONE });

    const renewed = await refresh(laptop);
    expect(renewed.status).toBe(200);
    laptop = deviceOf(renewed);
    const after = (await call(laptop, "get", "/auth/sessions")).body;
    expect(after.map((d: { id: string }) => d.id)).toEqual(before.map((d: { id: string }) => d.id));
    expect(after[0].startedAt).toBe(before[0].startedAt);
    expect(JSON.stringify(after)).not.toContain("tokenHash");

    expect((await call(laptop, "delete", `/auth/sessions/${after[1].id}`)).status).toBe(204);
    expect((await refresh(phone)).status).toBe(401);
    expect((await call(laptop, "delete", `/auth/sessions/${after[1].id}`)).status).toBe(404);
  });

  it("logs out every other device, and leaves this one alone", async () => {
    const [a, b] = [deviceOf(await login(PHONE)), deviceOf(await login())];
    expect((await call(laptop, "delete", "/auth/sessions")).status).toBe(204);
    for (const d of [a, b]) expect((await refresh(d)).status).toBe(401);
    laptop = deviceOf(await refresh(laptop));
    expect((await call(laptop, "get", "/auth/sessions")).body).toHaveLength(1);
  });

  it("does not log a device of someone else out", async () => {
    const other = await request(app).post("/api/v1/auth/register-customer").send({ email: `verify-devices-other-${suffix}@example.com`, password: PASSWORD });
    const [mine] = (await call(laptop, "get", "/auth/sessions")).body;
    expect((await call(deviceOf(other), "delete", `/auth/sessions/${mine.id}`)).status).toBe(404);
    await db.user.delete({ where: { id: other.body.user.id } });
  });

  it("logging out ends this device only", async () => {
    const phone = deviceOf(await login(PHONE));
    expect((await request(app).post("/api/v1/auth/logout").set("Cookie", phone.cookie)).status).toBe(204);
    expect((await refresh(phone)).status).toBe(401);
    laptop = deviceOf(await refresh(laptop));
    expect(laptop.token).toBeTruthy();
  });
});

describe("two-step login for a shop owner", () => {
  let secret = "";
  let codes: string[] = [];
  const nextCode = async () => {
    await db.adminTwoFactor.update({ where: { userId }, data: { lastUsedStep: stepAt(Date.now()) - 2 } });
    return codeAt(secret, stepAt(Date.now()));
  };

  it("needs the password to set up, then asks for a code at every log-in", async () => {
    expect((await call(laptop, "post", "/users/me/two-factor/setup", { password: "not-mine-1" })).status).toBe(400);
    const setup = await call(laptop, "post", "/users/me/two-factor/setup", { password: PASSWORD });
    expect(setup.status).toBe(200);
    secret = setup.body.secret;
    // Until a code is confirmed, nothing changes.
    expect((await login()).body.accessToken).toBeTruthy();
    const on = await call(laptop, "post", "/users/me/two-factor/enable", { code: codeAt(secret, stepAt(Date.now())) });
    expect(on.status).toBe(200);
    codes = on.body.recoveryCodes;

    const first = await login();
    expect(first.body).toEqual({ twoFactorRequired: true, challenge: expect.any(String), platformAdmin: false });
    expect(first.headers["set-cookie"]).toBeUndefined();
    const second = await request(app).post("/api/v1/auth/login/two-factor").send({ challenge: first.body.challenge, code: await nextCode() });
    expect(second.status).toBe(200);
    expect(second.body.user.id).toBe(userId);
  });

  it("writes no log-in of an owner to the platform's log", async () => {
    const actions = (await db.securityAuditEvent.findMany({ where: { userId } })).map((e) => e.action);
    expect(actions).toEqual(["account.two_factor_enabled"]);
  });

  it("turns off with the password and a code or a recovery code, and says so by email", async () => {
    const off = (body: object) => call(laptop, "post", "/users/me/two-factor/disable", body);
    expect((await off({ password: PASSWORD })).status).toBe(400);
    expect((await off({ password: "not-mine-1", recoveryCode: codes[0] })).status).toBe(400);
    expect((await off({ password: PASSWORD, code: "000000" })).status).toBe(400);
    expect((await call(laptop, "get", "/users/me/two-factor")).body.enabled).toBe(true);
    expect((await off({ password: PASSWORD, recoveryCode: codes[0] })).status).toBe(204);
    expect((await call(laptop, "get", "/users/me/two-factor")).body).toMatchObject({ enabled: false, recoveryCodesLeft: 0 });
    expect((await login()).body.accessToken).toBeTruthy();
    for (let i = 0; i < 40 && !sent.some((m) => m.subject === "Two-step login is off"); i++) await new Promise((r) => setTimeout(r, 50));
    expect(sent.filter((m) => m.to === EMAIL).map((m) => m.subject)).toEqual(expect.arrayContaining(["Two-step login is on", "Two-step login is off"]));
  });
});
