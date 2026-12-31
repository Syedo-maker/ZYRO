/**
 * ZYRO's own side (launch plan, phase 9): which shops need help and why, one shop's support page and what can be
 * done from it, what the owner sees of that, and the background jobs.
 */
process.env.RATE_LIMIT_ENABLED = "false";
process.env.TWO_FACTOR_KEY = Buffer.alloc(32, 7).toString("base64");
process.env.UPKEEP_QUEUE_NAME = `upkeep-support-${Date.now().toString(36)}`;
process.env.AI_QUEUE_NAME = `ai-support-${Date.now().toString(36)}`;

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let env: typeof import("../../src/config/env").env;
let shopsToHelp: typeof import("../../src/modules/platform/shopHealth").shopsToHelp;
const suffix = Date.now().toString(36);
const DAY = 86_400_000;
const sent: { to: string; subject: string; text: string }[] = [];
const userIds: string[] = [];

type Method = "get" | "post" | "put" | "patch" | "delete";
const call = (token: string | null, method: Method, path: string, body?: object) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (token) r = r.set("Authorization", `Bearer ${token}`);
  return body ? r.send(body) : r;
};
async function shop(tag: string, daysOld = 0) {
  const email = `verify-support-${tag}-${suffix}@example.com`;
  const reg = await call(null, "post", "/auth/register", { email, password: "password123", storeName: `Support ${tag}`, storeSlug: `verify-support-${tag}-${suffix}`, currency: "PKR" });
  expect(reg.status).toBe(201);
  userIds.push(reg.body.user.id);
  const id = (await call(reg.body.accessToken, "get", "/users/me/stores")).body[0].id as string;
  if (daysOld) await db.tenant.update({ where: { id }, data: { createdAt: new Date(Date.now() - daysOld * DAY) } });
  return { id, email, userId: reg.body.user.id as string, token: reg.body.accessToken as string, slug: `verify-support-${tag}-${suffix}` };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const mailTo = async (to: string, about: RegExp) => {
  for (let i = 0; i < 40 && !sent.some((m) => m.to === to && about.test(m.subject)); i++) await new Promise((r) => setTimeout(r, 50));
  return sent.filter((m) => m.to === to && about.test(m.subject));
};
const activityOf = async (s: Shop) => (await call(s.token, "get", `/stores/${s.id}/activity`)).body.data as { who: string; what: string }[];
const logged = (action: string) => db.securityAuditEvent.findMany({ where: { userId: admin.userId, action }, orderBy: { createdAt: "asc" } });

let admin: Shop;
let A: Shop;

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ env } = await import("../../src/config/env"));
  ({ shopsToHelp } = await import("../../src/modules/platform/shopHealth"));
  (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  await (await import("../../src/lib/mongo")).connectMongo();
  admin = await shop("admin");
  await db.user.update({ where: { id: admin.userId }, data: { platformRole: "SUPER_ADMIN" } });
  A = await shop("a");
}, 60_000);

afterAll(async () => {
  const { Product } = await import("../../src/models/Product.model");
  const tenants = await db.tenant.findMany({ where: { ownerId: { in: userIds } }, select: { id: true } });
  await Product.deleteMany({ storeId: { $in: tenants.map((t) => t.id) } });
  await db.securityAuditEvent.deleteMany({ where: { userId: { in: userIds } } });
  await db.tenant.deleteMany({ where: { ownerId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  (await import("../../src/lib/email")).setEmailGateway(undefined);
  const { QUEUES } = await import("../../src/lib/queues");
  await QUEUES.upkeep().obliterate({ force: true });
  await QUEUES.ai().obliterate({ force: true });
  for (const get of Object.values(QUEUES)) await get().close();
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

it("is for platform admins only, on every route", async () => {
  const routes: [Method, string, object?][] = [
    ["get", `/platform/tenants/${A.id}`],
    ["put", `/platform/tenants/${A.id}/plan`, { plan: "BUSINESS", months: 12, reason: "because I say so" }],
    ["put", `/platform/tenants/${admin.id}/pause`, { reason: "because I say so" }],
    ["delete", `/platform/tenants/${A.id}/pause`],
    ["delete", `/platform/tenants/${A.id}/two-factor`],
    ["get", "/platform/jobs"],
    ["post", "/platform/jobs/upkeep/retry"],
    ["delete", "/platform/jobs/upkeep/failed"],
  ];
  for (const [method, path, body] of routes) {
    expect([path, (await call(A.token, method, path, body)).status]).toEqual([path, 403]);
    expect([path, (await call(null, method, path, body)).status]).toEqual([path, 401]);
  }
  expect((await db.tenant.findUniqueOrThrow({ where: { id: A.id } })).plan).toBe("FREE");
});

describe("shops that need help", () => {
  it("are found, each with its reasons, and nobody else is", async () => {
    const { Product } = await import("../../src/models/Product.model");
    const closed = { isOpen: false };
    const [empty, ready, fresh, ending, renews, down, quiet, busy, paused] = await Promise.all([
      shop("empty", 5), shop("ready", 5), shop("fresh"), shop("ending"), shop("renews"), shop("down"), shop("quiet", 200), shop("busy", 200), shop("paused", 5),
    ]);
    for (const s of [empty, ready, fresh, paused]) await db.tenant.update({ where: { id: s.id }, data: closed });
    await db.tenant.update({ where: { id: paused.id }, data: { pausedAt: new Date() } });
    await Product.create({ storeId: ready.id, title: "Cup", price: 400, category: "kitchen" });
    const soon = { plan: "PRO" as const, planExpiresAt: new Date(Date.now() + 3 * DAY) };
    await db.tenant.update({ where: { id: ending.id }, data: soon });
    await db.tenant.update({ where: { id: renews.id }, data: { ...soon, stripeSubscriptionId: `sub_${suffix}` } });
    await db.tenant.update({ where: { id: down.id }, data: { domainFailingAt: new Date() } });
    const month = new Date(Date.now() - 20 * DAY).toISOString().slice(0, 7);
    for (const s of [quiet, busy]) await db.tenantMonthlyUsage.create({ data: { tenantId: s.id, month, onlineOrders: 6, posOrders: 6 } });
    await db.order.create({ data: { tenantId: busy.id, orderNumber: 1, channel: "ONLINE", currency: "PKR", subtotal: 400, total: 400, createdAt: new Date(Date.now() - 2 * DAY) } });

    const found = await shopsToHelp();
    const why = (s: Shop) => found.get(s.id);
    expect(why(empty)).toEqual(["no_products"]);
    expect(why(ready)).toEqual(["not_opened"]);
    expect(why(ending)).toEqual(["plan_ending"]);
    expect(why(down)).toEqual(["domain_down"]);
    expect(why(quiet)).toEqual(["stopped_selling"]);
    for (const s of [fresh, renews, busy, paused, A]) expect(why(s)).toBeUndefined();

    const list = async (query: string) => (await call(admin.token, "get", `/platform/tenants?limit=100&${query}&q=verify-support`)).body.data as { id: string; help: string[]; paused: boolean; open: boolean }[];
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).filter((id) => [empty, ready, fresh, ending, renews, down, quiet, busy, paused, A].some((s) => s.id === id)).sort();
    expect(ids(await list("show=help"))).toEqual([empty, ready, ending, down, quiet].map((s) => s.id).sort());
    expect(ids(await list("show=paid"))).toEqual([ending, renews].map((s) => s.id).sort());
    expect(ids(await list("show=paused"))).toEqual([paused.id]);
    expect((await list("show=help")).find((r) => r.id === quiet.id)).toMatchObject({ help: ["stopped_selling"], paused: false });
    expect((await call(admin.token, "get", "/platform/tenants?show=everything")).status).toBe(400);
    expect((await call(admin.token, "get", "/platform/summary")).body.waiting.shopsToHelp).toBeGreaterThanOrEqual(5);
  }, 60_000);
});

describe("one shop's support page", () => {
  it("is found by the owner's email, says how the shop is, and nothing about its customers", async () => {
    await db.customer.create({ data: { tenantId: A.id, name: "Ayesha Khan", email: `ayesha-${suffix}@example.com`, phone: "03001234567" } });
    const list = await call(admin.token, "get", `/platform/tenants?q=${encodeURIComponent(A.email.toUpperCase())}`);
    expect(list.body.data).toHaveLength(1);
    expect(JSON.stringify(list.body)).not.toContain("@");

    const page = await call(admin.token, "get", `/platform/tenants/${A.id}`);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({
      name: "Support a", slug: A.slug, open: true, paused: null, help: [], team: 0, domain: null, planPayments: [],
      owner: { email: A.email, twoStep: false }, plan: { tier: "FREE", name: "Free", paidWithStripe: false }, orders: { total: 0, thisMonth: 0 },
    });
    expect(page.body.owner.lastSeenAt).not.toBeNull();
    expect(page.body.missing).toContain("product");
    expect(JSON.stringify(page.body)).not.toMatch(/Ayesha|03001234567|ayesha-|passwordHash/);
    expect((await call(admin.token, "get", "/platform/tenants/nothing-here")).status).toBe(404);
  });

  it("tells the owner that ZYRO looked, once a day, and the security log who it was", async () => {
    await call(admin.token, "get", `/platform/tenants/${A.id}`);
    const lines = (await activityOf(A)).filter((l) => l.who === "ZYRO");
    expect(lines).toEqual([expect.objectContaining({ what: "opened the shop's support page" })]);
    const log = await logged("admin.shop_viewed");
    expect(log.filter((e) => (e.details as { shop: string }).shop === A.slug)).toHaveLength(1);
    expect(JSON.stringify(await activityOf(A))).not.toContain(admin.email);
  });
});

describe("giving a plan", () => {
  it("needs a reason, starts now, adds to what is left, and tells the owner", async () => {
    const give = (body: object) => call(admin.token, "put", `/platform/tenants/${A.id}/plan`, body);
    expect((await give({ plan: "PRO", months: 1 })).status).toBe(400);
    expect((await give({ plan: "PRO", months: 25, reason: "a very long gift" })).status).toBe(400);
    expect((await give({ plan: "PRO", months: 1, reason: "Sorry for the outage" })).status).toBe(204);
    const first = await db.tenant.findUniqueOrThrow({ where: { id: A.id } });
    expect(first.plan).toBe("PRO");
    expect(await mailTo(A.email, /is on Pro until/)).toHaveLength(1);

    expect((await give({ plan: "PRO", months: 2, reason: "Two more, as promised" })).status).toBe(204);
    const second = await db.tenant.findUniqueOrThrow({ where: { id: A.id } });
    const added = (second.planExpiresAt!.getTime() - first.planExpiresAt!.getTime()) / DAY;
    expect(added).toBeGreaterThan(57);
    expect(added).toBeLessThan(64);

    const audit = await db.planAuditEvent.findMany({ where: { tenantId: A.id, action: "plan_set_by_admin" }, orderBy: { createdAt: "asc" } });
    expect(audit).toHaveLength(2);
    expect(audit[0]).toMatchObject({ actorKind: "admin", actorUserId: admin.userId, details: { reason: "Sorry for the outage", months: 1 } });
    expect((await activityOf(A))[0].what).toMatch(/^set the plan to Pro until /);

    expect((await give({ plan: "FREE", reason: "They asked for it" })).status).toBe(204);
    expect(await db.tenant.findUniqueOrThrow({ where: { id: A.id } })).toMatchObject({ plan: "FREE", planExpiresAt: null });
  });

  it("is refused for a Stripe subscription, and to an admin who may not decide plan payments", async () => {
    await db.tenant.update({ where: { id: A.id }, data: { stripeSubscriptionId: `sub_a_${suffix}` } });
    const give = () => call(admin.token, "put", `/platform/tenants/${A.id}/plan`, { plan: "PRO", months: 1, reason: "a small gift" });
    expect((await give()).status).toBe(409);
    await db.tenant.update({ where: { id: A.id }, data: { stripeSubscriptionId: null } });
    const before = env.planPayments.approverEmails;
    env.planPayments.approverEmails = ["somebody-else@example.com"];
    try {
      expect((await give()).status).toBe(403);
    } finally {
      env.planPayments.approverEmails = before;
    }
    expect((await db.tenant.findUniqueOrThrow({ where: { id: A.id } })).plan).toBe("FREE");
  });
});

describe("pausing a shop", () => {
  const pause = (id: string, reason?: string) => call(admin.token, "put", `/platform/tenants/${id}/pause`, reason ? { reason } : {});

  it("closes it, tells the owner why, stops waiting emails, and the owner cannot open it", async () => {
    const campaign = await db.campaign.create({ data: { tenantId: A.id, subject: "Eid sale", body: "Come in", audience: "all", status: "SENDING" } as never });
    const customer = await db.customer.findFirstOrThrow({ where: { tenantId: A.id } });
    await db.campaignEmail.create({ data: { tenantId: A.id, campaignId: campaign.id, customerId: customer.id } as never });

    expect((await pause(A.id)).status).toBe(400);
    expect((await pause(A.id, "The shop sells copies of a brand.")).status).toBe(204);
    expect((await pause(A.id, "The shop sells copies of a brand.")).status).toBe(409);
    expect((await call(null, "get", `/stores/${A.slug}`)).body.open).toBe(false);
    expect((await call(A.token, "get", "/users/me/stores")).body[0].pausedReason).toBe("The shop sells copies of a brand.");
    const open = await call(A.token, "put", `/stores/${A.id}/open`, { open: true });
    expect(open.status).toBe(409);
    expect(open.body.detail).toMatch(/ZYRO has paused/);
    expect((await mailTo(A.email, /is paused/))[0].text).toContain("copies of a brand");
    expect(await db.campaignEmail.findMany({ where: { campaignId: campaign.id }, select: { status: true } })).toEqual([{ status: "FAILED" }]);
    expect((await activityOf(A))[0]).toMatchObject({ who: "ZYRO", what: "paused the shop: The shop sells copies of a brand." });
    expect((await logged("admin.shop_paused")).at(-1)?.details).toMatchObject({ shop: A.slug });
  });

  it("opens it again afterwards, and leaves a shop closed that was closed before", async () => {
    const unpause = (id: string) => call(admin.token, "delete", `/platform/tenants/${id}/pause`);
    expect((await unpause(A.id)).status).toBe(204);
    expect((await unpause(A.id)).status).toBe(409);
    expect(await db.tenant.findUniqueOrThrow({ where: { id: A.id } })).toMatchObject({ isOpen: true, pausedAt: null, pausedReason: null });
    expect(await mailTo(A.email, /no longer paused/)).toHaveLength(1);

    await db.tenant.update({ where: { id: A.id }, data: { isOpen: false } });
    await pause(A.id, "Checking something");
    await unpause(A.id);
    expect((await db.tenant.findUniqueOrThrow({ where: { id: A.id } })).isOpen).toBe(false);
  });
});

it("turns off a locked-out owner's two-step login, logs every device out and tells them", async () => {
  const remove = () => call(admin.token, "delete", `/platform/tenants/${A.id}/two-factor`);
  expect((await remove()).status).toBe(409);
  await db.adminTwoFactor.create({ data: { userId: A.userId, secretEnc: "sealed", enabledAt: new Date() } });
  expect((await call(null, "post", "/auth/login", { email: A.email, password: "password123" })).body.twoFactorRequired).toBe(true);
  expect((await remove()).status).toBe(204);
  expect(await db.refreshToken.count({ where: { userId: A.userId } })).toBe(0);
  expect((await call(null, "post", "/auth/login", { email: A.email, password: "password123" })).body.accessToken).toBeTruthy();
  expect(await mailTo(A.email, /Two-step login is off/)).toHaveLength(1);
  expect(await logged("admin.owner_two_factor_removed")).toHaveLength(1);

  await db.adminTwoFactor.create({ data: { userId: admin.userId, secretEnc: "sealed", enabledAt: new Date() } });
  expect((await call(admin.token, "delete", `/platform/tenants/${admin.id}/two-factor`)).status).toBe(403);
  await db.adminTwoFactor.deleteMany({ where: { userId: admin.userId } });
});

describe("background jobs", () => {
  type Row = { name: string; waiting: number; failed: number; mayRetry: boolean; failures: { why: string }[] };
  const row = async (name: string) => ((await call(admin.token, "get", "/platform/jobs")).body.data as Row[]).find((q) => q.name === name)!;
  async function fail(name: string, why: string) {
    const { Worker } = await import("bullmq");
    const { getBullRedis } = await import("../../src/lib/redis");
    const { QUEUES } = await import("../../src/lib/queues");
    const queue = QUEUES[name]();
    const worker = new Worker(queue.name, async () => { throw new Error(why); }, { connection: getBullRedis() });
    const failed = new Promise((done) => worker.once("failed", done));
    await queue.add("run", { secret: "a customer's words" }, { removeOnFail: 50 });
    await failed;
    await worker.close();
  }

  it("says why one failed without its contents or anybody's address, does it again, and forgets it", async () => {
    await fail("upkeep", "550 no mailbox for ayesha@example.com\nat line 3");
    const shown = await row("upkeep");
    expect(shown).toMatchObject({ failed: 1, mayRetry: true, failures: [{ why: "550 no mailbox for [email]" }] });
    expect(JSON.stringify(shown)).not.toContain("customer's words");
    expect((await call(admin.token, "get", "/platform/summary")).body.waiting.failedJobs).toBeGreaterThanOrEqual(1);

    expect((await call(admin.token, "post", "/platform/jobs/upkeep/retry")).body).toEqual({ count: 1 });
    expect(await row("upkeep")).toMatchObject({ failed: 0, waiting: 1 });
  });

  it("never makes an AI answer again, only forgets it, and knows no other queue", async () => {
    await fail("ai", "too many requests");
    expect(await row("ai")).toMatchObject({ failed: 1, mayRetry: false });
    expect((await call(admin.token, "post", "/platform/jobs/ai/retry")).status).toBe(409);
    expect((await call(admin.token, "delete", "/platform/jobs/ai/failed")).body).toEqual({ count: 1 });
    expect((await row("ai")).failed).toBe(0);
    expect((await call(admin.token, "post", "/platform/jobs/constructor/retry")).status).toBe(404);
  });
});
