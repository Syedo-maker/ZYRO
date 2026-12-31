/**
 * Staff invitations, against real Postgres: the person joins from an emailed link with a password only they
 * know, a link works once, and an account someone else made with their email does not get into the shop.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let useEmail: typeof import("../../src/lib/email").setEmailGateway;
const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-inv-${tag}-${suffix}@mail.zyro-tests.pk`;
const sent: { to: string; subject: string; text: string }[] = [];
const PASSWORD = "password123";

const call = async (method: "get" | "post" | "patch" | "delete", path: string, token?: string, body?: unknown) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (token) r = r.set("Authorization", `Bearer ${token}`);
  const res = await (body === undefined ? r : r.send(body as object));
  return { status: res.status, body: res.body, cookie: ((res.headers["set-cookie"] ?? []) as unknown as string[]).find((c) => c.startsWith("refreshToken="))?.split(";")[0] };
};
const register = async (tag: string) => {
  const token = (await call("post", "/auth/register", undefined, { email: mail(tag), password: PASSWORD, storeName: `Shop ${tag}`, storeSlug: `e2e-inv-${tag}-${suffix}`, currency: "PKR" })).body.accessToken as string;
  await db.user.update({ where: { email: mail(tag) }, data: { emailVerifiedAt: new Date() } });
  return { token, id: (await call("get", "/users/me/stores", token)).body[0].id as string };
};
const login = async (tag: string, password = PASSWORD) => call("post", "/auth/login", undefined, { email: mail(tag), password });
/** The secret in the newest mail to this address whose link opens `page` (mails go out after the answer). */
async function secret(tag: string, page: string, count = 1): Promise<string> {
  for (let i = 0; i < 80; i++) {
    const mails = sent.filter((m) => m.to === mail(tag) && m.text.includes(`${page}?token=`));
    if (mails.length >= count) return /token=([\w-]+)/.exec(mails[mails.length - 1].text)![1];
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`nothing for ${page} was sent to ${mail(tag)}`);
}

let shop: { token: string; id: string };
let other: { token: string; id: string };
const invite = (tag: string, role = "cashier", s = shop) => call("post", `/stores/${s.id}/staff/invites`, s.token, { email: mail(tag), role });
const join = (token: string, extra: object = {}) => call("post", "/auth/invite", undefined, { token, ...extra });
const team = async () => ((await call("get", `/stores/${shop.id}/staff`, shop.token)).body as { email: string; role: string }[]).map((m) => `${m.email} ${m.role}`);

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ setEmailGateway: useEmail } = await import("../../src/lib/email"));
  await (await import("../../src/lib/mongo")).connectMongo();
  useEmail({ send: async (m) => void sent.push(m) });
  shop = await register("owner");
  other = await register("other");
  // Room for everyone here; the limit has its own test.
  await db.tenant.update({ where: { id: shop.id }, data: { plan: "PRO", planExpiresAt: new Date(Date.now() + 86_400_000) } });
}, 60_000);

afterAll(async () => {
  useEmail(undefined);
  await db.tenant.deleteMany({ where: { id: { in: [shop.id, other.id] } } });
  await db.user.deleteMany({ where: { email: { contains: `-${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

it("someone new joins with a password only they know, and the link then stops working", async () => {
  expect((await invite("new", "manager")).status).toBe(201);
  expect((await call("get", `/stores/${shop.id}/staff/invites`, shop.token)).body).toMatchObject([{ email: mail("new"), role: "manager", expired: false }]);
  expect(await team()).toEqual([]);
  const token = await secret("new", "/join");
  expect((await call("get", `/auth/invite?token=${token}`)).body).toEqual({ shop: "Shop owner", email: mail("new"), role: "manager", needsPassword: true });
  expect((await join(token)).status).toBe(400); // no password chosen
  const answers = await Promise.all([join(token, { name: "Sana", password: "her-own-secret" }), join(token, { name: "Sana", password: "her-own-secret" })]);
  expect(answers.map((a) => a.status).sort()[0]).toBe(200);
  expect(answers.filter((a) => a.status === 200)).toHaveLength(1);
  expect(await team()).toEqual([`${mail("new")} manager`]);
  expect((await call("get", `/stores/${shop.id}/staff/invites`, shop.token)).body).toEqual([]);
  expect((await call("get", `/auth/invite?token=${token}`)).status).toBe(400);

  const session = await login("new", "her-own-secret");
  expect((await call("get", "/users/me", session.body.accessToken)).body).toMatchObject({ name: "Sana", emailVerified: true });
  expect((await call("get", "/users/me/stores", session.body.accessToken)).body.map((s: { id: string }) => s.id)).toEqual([shop.id]);
});

it("a person with a confirmed account joins without a new password", async () => {
  await invite("other");
  const token = await secret("other", "/join");
  expect((await call("get", `/auth/invite?token=${token}`)).body.needsPassword).toBe(false);
  // A password sent anyway changes nothing.
  expect((await join(token, { password: "not-asked-for" })).status).toBe(200);
  expect((await login("other")).status).toBe(200);
  expect(await team()).toContain(`${mail("other")} cashier`);
});

it("an account someone else made with this email does not get into the shop", async () => {
  const squatter = await call("post", "/auth/register-customer", undefined, { email: mail("taken"), password: PASSWORD });
  await call("post", "/auth/change-email", squatter.body.accessToken, { email: mail("thief"), password: PASSWORD });
  const moveAway = await secret("thief", "/verify-email");
  await invite("taken");
  const token = await secret("taken", "/join");
  expect((await call("get", `/auth/invite?token=${token}`)).body.needsPassword).toBe(true);
  expect((await join(token, { password: "the-real-person" })).status).toBe(200);
  expect((await login("taken")).status).toBe(401);
  expect((await login("taken", "the-real-person")).status).toBe(200);
  expect(await db.refreshToken.count({ where: { user: { email: mail("taken") } } })).toBe(1); // only the login just above
  expect((await call("post", "/auth/verify-email", undefined, { token: moveAway })).status).toBe(400);
});

it("a newer invitation replaces the older one, and a cancelled or expired one stops working", async () => {
  await invite("again");
  const first = await secret("again", "/join");
  await invite("again", "manager");
  const second = await secret("again", "/join", 2);
  expect((await join(first, { password: PASSWORD })).status).toBe(400);
  expect((await call("get", `/auth/invite?token=${second}`)).body.role).toBe("manager");
  const [open] = (await call("get", `/stores/${shop.id}/staff/invites`, shop.token)).body;
  expect((await call("delete", `/stores/${other.id}/staff/invites/${open.id}`, other.token)).status).toBe(404); // another shop's
  await db.staffInvite.update({ where: { id: open.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await join(second, { password: PASSWORD })).status).toBe(400);
  expect((await call("get", `/stores/${shop.id}/staff/invites`, shop.token)).body[0].expired).toBe(true);
  expect((await call("delete", `/stores/${shop.id}/staff/invites/${open.id}`, shop.token)).status).toBe(204);
});

it("only the owner invites, with a confirmed email, and never themselves or someone already there", async () => {
  const staff = (await login("other")).body.accessToken;
  expect((await call("post", `/stores/${shop.id}/staff/invites`, staff, { email: mail("x"), role: "manager" })).status).toBe(403);
  expect((await call("get", `/stores/${shop.id}/staff/invites`, staff)).status).toBe(403);
  expect((await invite("owner")).status).toBe(409);
  expect((await invite("other")).status).toBe(409);
  expect((await call("post", `/stores/${shop.id}/staff/invites`, shop.token, { email: mail("x"), role: "owner" })).status).toBe(400);
  await db.user.update({ where: { email: mail("owner") }, data: { emailVerifiedAt: null } });
  expect((await invite("x")).body.detail).toMatch(/Confirm your own email first/);
  await db.user.update({ where: { email: mail("owner") }, data: { emailVerifiedAt: new Date() } });
});

it("open invitations count towards the plan's staff limit, and it is checked again on joining", async () => {
  const { PLANS } = await import("../../src/lib/plans");
  const limit = PLANS.FREE.maxStaff;
  for (let i = 0; i < limit; i++) expect((await invite(`free${i}`, "cashier", other)).status).toBe(201);
  expect((await invite("over", "cashier", other)).status).toBe(402);
  expect((await invite("free0", "manager", other)).status).toBe(201); // sending one again is not one more
  for (let i = 0; i < limit; i++) {
    const user = await db.user.findUniqueOrThrow({ where: { email: mail(i ? "new" : "taken") } });
    if (i < 2) await db.staffMember.create({ data: { tenantId: other.id, userId: user.id, permissions: ["POS_SELL"] } });
  }
  if (limit <= 2) expect((await join(await secret("free0", "/join", 2), { password: PASSWORD })).status).toBe(402);
});

it("changing or resetting a password also stops a waiting move to another email", async () => {
  await call("post", "/auth/register-customer", undefined, { email: mail("moved"), password: PASSWORD });
  const token = (await login("moved")).body.accessToken;
  await call("post", "/auth/change-email", token, { email: mail("away1"), password: PASSWORD });
  const one = await secret("away1", "/verify-email");
  expect((await call("post", "/auth/change-password", token, { currentPassword: PASSWORD, newPassword: "second-password" })).status).toBe(204);
  expect((await call("post", "/auth/verify-email", undefined, { token: one })).status).toBe(400);
  await call("post", "/auth/change-email", token, { email: mail("away2"), password: "second-password" });
  const two = await secret("away2", "/verify-email");
  await call("post", "/auth/forgot-password", undefined, { email: mail("moved") });
  expect((await call("post", "/auth/reset-password", undefined, { token: await secret("moved", "/reset-password"), password: "third-password" })).status).toBe(200);
  expect((await call("post", "/auth/verify-email", undefined, { token: two })).status).toBe(400);
});
