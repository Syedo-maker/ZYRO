/**
 * Send feedback and the platform inbox (2026-12), with rate limiting switched on. Every visitor gets
 * their own made-up address through X-Forwarded-For (TRUST_PROXY=1), so the per-address limit can be
 * tested; a private Redis prefix keeps these counters apart from other tests.
 */
process.env.RATE_LIMIT_ENABLED = "true";
process.env.RATE_LIMIT_PREFIX = `rl-feedback-test-${Date.now().toString(36)}:`;
process.env.RATE_LIMIT_FEEDBACK_IP_MAX = "3";
process.env.RATE_LIMIT_FEEDBACK_USER_MAX = "2";
process.env.RATE_LIMIT_API_MAX = "5000";
process.env.RATE_LIMIT_REGISTER_MAX = "100";
process.env.TRUST_PROXY = "1";

import request from "supertest";
import type { Express } from "express";
import { createHmac } from "node:crypto";

let app: Express;
let prismaUnscoped: typeof import("../../src/lib/prisma").prismaUnscoped;
const suffix = Date.now().toString(36);
const marker = `fbtest-${suffix}`;
/** A message of exactly 10 characters (the shortest allowed), unique to this run. */
const tenChars = `z${suffix}`.padEnd(10, "z").slice(0, 10);
const userIds: string[] = [];
const tenantIds: string[] = [];
let owner = "";
let admin = "";
let shopper = { token: "", id: "" };
let nextAddress = 1;
/** Every address a request in this file came from, so the rate-limit keys can be checked against them. */
const usedAddresses = ["127.0.0.1", "::1"];
/** A fresh made-up address for each visitor (TEST-NET-3, never routed). */
const address = () => {
  const a = `203.0.113.${nextAddress++}`;
  usedAddresses.push(a);
  return a;
};

/** Every way an address can be written: IPv4 as is, and IPv4-mapped IPv6 as Node reports it. */
const addressForms = (a: string) => (/^\d+\.\d+\.\d+\.\d+$/.test(a) ? [a, `::ffff:${a}`, `::FFFF:${a}`] : [a, a.toLowerCase(), a.toUpperCase()]);
const escapeRegExp = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * What is wrong with a feedback rate-limit key, or null when it is right: it must end in the
 * 32-character hex hash and hold no raw address in any written form. The whole key is checked, so a
 * hash that happens to contain "ffff" (or any other hex) is never mistaken for an address.
 */
function keyProblem(key: string, prefix: string, addresses: readonly string[]): string | null {
  if (!new RegExp(`^${escapeRegExp(prefix)}feedback-ip:[0-9a-f]{32}$`).test(key)) return `not prefix + "feedback-ip:" + a 32-character hex hash: ${key}`;
  for (const a of addresses) for (const form of addressForms(a)) if (key.includes(form)) return `holds the address ${form}`;
  return null;
}
/** The key the app makes (src/middleware/rateLimit.middleware.ts, hashedAddress), rebuilt here for fixed inputs. */
const hashed = (secret: string, day: string, ip: string) => createHmac("sha256", secret).update(`feedback|${day}|${ip}`).digest("hex").slice(0, 32);

const valid = (extra: Record<string, unknown> = {}) => ({
  rating: 4,
  type: "idea",
  message: `${marker} please add bulk upload`,
  pagePath: "/admin/products",
  appVersion: "1.0.0+abc1234",
  ...extra,
});

const send = (body: unknown, opts: { ip?: string; token?: string } = {}) => {
  const r = request(app).post("/api/v1/feedback").set("X-Forwarded-For", opts.ip ?? address());
  if (opts.token) r.set("Authorization", `Bearer ${opts.token}`);
  return r.send(body as object);
};
const as = (token: string) => ({
  get: (path: string) => request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).set("X-Forwarded-For", address()),
  patch: (path: string, body: object) => request(app).patch(`/api/v1${path}`).set("Authorization", `Bearer ${token}`).set("X-Forwarded-For", address()).send(body),
});
const mine = () => prismaUnscoped.feedback.findMany({ where: { message: { contains: marker } }, orderBy: { createdAt: "asc" } });

async function registerOwner(tag: string) {
  const reg = await request(app)
    .post("/api/v1/auth/register")
    .set("X-Forwarded-For", address())
    .send({ email: `verify-fb-${tag}-${suffix}@example.com`, password: "password123", storeName: `Verify FB ${tag}`, storeSlug: `verify-fb-${tag}-${suffix}`, currency: "PKR" });
  expect(reg.status).toBe(201);
  userIds.push(reg.body.user.id);
  const stores = await request(app).get("/api/v1/users/me/stores").set("Authorization", `Bearer ${reg.body.accessToken}`);
  tenantIds.push(...stores.body.map((s: { id: string }) => s.id));
  return reg.body.accessToken as string;
}

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped } = await import("../../src/lib/prisma"));
  owner = await registerOwner("owner");
  admin = await registerOwner("admin");
  await prismaUnscoped.user.updateMany({ where: { email: `verify-fb-admin-${suffix}@example.com` }, data: { platformRole: "SUPER_ADMIN" } });
  const c = await request(app)
    .post("/api/v1/auth/register-customer")
    .set("X-Forwarded-For", address())
    .send({ email: `verify-fb-shopper-${suffix}@example.com`, password: "password123", name: "Feedback Shopper" });
  expect(c.status).toBe(201);
  shopper = { token: c.body.accessToken, id: c.body.user.id };
  userIds.push(shopper.id);
}, 60_000);

afterAll(async () => {
  await prismaUnscoped.feedback.deleteMany({ where: { OR: [{ message: { contains: marker } }, { message: tenChars }] } });
  for (const t of tenantIds) await prismaUnscoped.tenant.deleteMany({ where: { id: t } });
  await prismaUnscoped.user.deleteMany({ where: { id: { in: userIds } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await prismaUnscoped.$disconnect();
});

describe("sending feedback", () => {
  it("anyone may send it; nothing links it to a person unless they were logged in", async () => {
    const res = await send(valid({ contactEmail: "  Reply.Me@Example.com " }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ received: true });
    const [row] = await mine();
    expect(row).toMatchObject({ rating: 4, type: "idea", pagePath: "/admin/products", appVersion: "1.0.0+abc1234", userId: null, status: "new", contactEmail: "reply.me@example.com" });
    // No address is stored anywhere in the row.
    expect(JSON.stringify(row)).not.toMatch(/203\.0\.113\./);
  });

  it("links the account when the sender is logged in, and treats a bad token as not logged in", async () => {
    expect((await send(valid({ message: `${marker} logged in shopper`, type: "praise", rating: 5 }), { token: shopper.token })).status).toBe(201);
    expect((await send(valid({ message: `${marker} with a broken token` }), { token: "not-a-real-token" })).status).toBe(201);
    const rows = await mine();
    expect(rows.find((r) => r.message.endsWith("logged in shopper"))?.userId).toBe(shopper.id);
    expect(rows.find((r) => r.message.endsWith("with a broken token"))?.userId).toBeNull();
  });

  it("checks every field on the server", async () => {
    const bad: Record<string, unknown>[] = [
      { message: "too short" }, // 9 characters
      { message: `${marker} ${"x".repeat(1000)}` },
      { message: "          " },
      { rating: 0 },
      { rating: 6 },
      { rating: 2.5 },
      { rating: "5" },
      { type: "rant" },
      { contactEmail: "not an email" },
      { pagePath: "https://evil.example.com/" },
      { pagePath: "/reset?token=secret" },
      { appVersion: "<script>" },
      { surprise: "field" },
    ];
    for (const change of bad) {
      const res = await send(valid(change));
      expect([res.status, change]).toEqual([400, change]);
      expect(res.body.type).toBe("https://zyro.dev/errors/validation-failed");
    }
    const missing = await send({ rating: 3 });
    expect(missing.status).toBe(400);
    // The limits themselves are allowed: exactly 10 and exactly 1000 characters.
    expect((await send(valid({ message: tenChars }))).status).toBe(201);
    expect((await send(valid({ message: `${marker} `.padEnd(1000, "y") }))).status).toBe(201);
  });

  it("takes a question or a report without stars, with an email to answer to", async () => {
    const question = { type: "question", message: `${marker} how do I change my plan?`, contactEmail: "Shop@Example.com", pagePath: "/contact", appVersion: "1.0.0" };
    expect((await send(question)).status).toBe(201);
    expect((await mine()).find((r) => r.type === "question")).toMatchObject({ rating: null, contactEmail: "shop@example.com", status: "new" });
    expect((await send({ ...question, contactEmail: "" })).body.detail).toMatch(/contactEmail/);
    expect((await send({ ...question, type: "report", contactEmail: undefined })).status).toBe(400);
    expect((await send({ ...question, rating: 5 })).body.detail).toMatch(/rating/);
    // Feedback still needs its stars.
    expect((await send(valid({ rating: undefined }))).body.detail).toMatch(/rating/);
    const inbox = await as(admin).get(`/platform/feedback?type=question&q=${marker}`);
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0].rating).toBeNull();
    await prismaUnscoped.feedback.deleteMany({ where: { type: "question", message: { contains: marker } } });
  });

  it("stores hostile text as plain text, exactly as typed", async () => {
    const hostile = `${marker} <script>alert(1)</script> [click](javascript:alert(1)) <img src=x onerror=alert(1)>`;
    expect((await send(valid({ message: hostile, type: "bug", rating: 1 }))).status).toBe(201);
    const row = (await mine()).find((r) => r.type === "bug" && r.rating === 1);
    expect(row?.message).toBe(hostile);
  });

  it("a filled-in hidden field gets the same answer and stores nothing", async () => {
    const before = (await mine()).length;
    const res = await send(valid({ message: `${marker} from a bot`, website: "http://spam.example.com" }));
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ received: true });
    expect((await mine()).length).toBe(before);
  });
});

describe("rate limits", () => {
  it("allows a few messages per address, then refuses with Retry-After; another address is not affected", async () => {
    const ip = address();
    for (let i = 0; i < 3; i++) expect((await send(valid({ message: `${marker} burst ${i}` }), { ip })).status).toBe(201);
    const blocked = await send(valid({ message: `${marker} burst 3` }), { ip });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    expect((await send(valid({ message: `${marker} other visitor` }))).status).toBe(201);
  });

  it("keeps no raw address in the rate-limit counters", async () => {
    // One visitor from an IPv6 address too, so both forms are in the counters.
    const v6 = "2001:db8::42";
    usedAddresses.push(v6);
    expect((await send(valid({ message: `${marker} from IPv6` }), { ip: v6 })).status).toBe(201);
    const redis = (await import("../../src/lib/redis")).getRedis();
    const prefix = process.env.RATE_LIMIT_PREFIX!;
    const keys = await redis.keys(`${prefix}feedback-ip:*`);
    expect(keys.length).toBeGreaterThan(1);
    for (const key of keys) expect(keyProblem(key, prefix, usedAddresses)).toBeNull();
  });

  describe("the key check itself", () => {
    const prefix = "rl-test:";
    const ip = "203.0.113.9";

    it("passes for any hash, including ones that contain ffff", () => {
      const cases: [string, string, string][] = [
        // The case that broke CI on 2026-12-17: the CI secret, that day, and the 20th test address.
        ["ci-only-not-a-real-secret-0123456789abcdef", "2026-12-17", "203.0.113.20"],
        ["test-secret-852", "2026-12-17", ip],
        ["test-secret-3323", "2026-12-17", ip],
        ["ci-only-not-a-real-secret-0123456789abcdef", "2026-12-16", ip],
        ["ci-only-not-a-real-secret-0123456789abcdef", "2026-12-18", ip],
        ["another-secret", "2027-01-01", "2001:db8::42"],
      ];
      const hashes = cases.map(([secret, day, from]) => hashed(secret, day, from));
      // The first three really do contain "ffff", which the old check took for an IPv6 address.
      expect(hashes.slice(0, 3).every((h) => h.includes("ffff"))).toBe(true);
      expect(hashes[0]).toBe("ffff46824b70d97383267f0f72f5c430");
      for (const h of hashes) expect(keyProblem(`${prefix}feedback-ip:${h}`, prefix, [ip, "203.0.113.20", "2001:db8::42"])).toBeNull();
    });

    it("fails when a raw address is in the key, IPv4 or IPv6", () => {
      const h = hashed("test-secret-852", "2026-12-17", ip);
      const bad = [
        `${prefix}feedback-ip:${ip}`,
        `${prefix}feedback-ip:::ffff:${ip}`,
        `${prefix}feedback-ip:2001:db8::42`,
        `${prefix}feedback-ip:${h}${ip}`,
        `${prefix}feedback-ip:${ip}:${h}`,
        `${prefix}feedback-ip:${h.slice(0, 20)}`,
        `${prefix}feedback-ip:${h.toUpperCase()}`,
      ];
      for (const key of bad) expect(keyProblem(key, prefix, [ip, "2001:db8::42"])).not.toBeNull();
      // The address check on its own: the key has the right shape, but an address sits in its prefix.
      expect(keyProblem(`rl-${ip}:feedback-ip:${h}`, `rl-${ip}:`, [ip])).toBe(`holds the address ${ip}`);
      expect(keyProblem(`rl-::ffff:${ip}:feedback-ip:${h}`, `rl-::ffff:${ip}:`, [ip])).toBe(`holds the address ${ip}`);
      expect(keyProblem(`rl-2001:db8::42:feedback-ip:${h}`, "rl-2001:db8::42:", ["2001:db8::42"])).toBe("holds the address 2001:db8::42");
    });
  });

  it("limits a signed-in account across addresses", async () => {
    const token = owner;
    expect((await send(valid({ message: `${marker} owner one` }), { token })).status).toBe(201);
    expect((await send(valid({ message: `${marker} owner two` }), { token })).status).toBe(201);
    expect((await send(valid({ message: `${marker} owner three` }), { token })).status).toBe(429);
  });
});

describe("the inbox (platform admins only)", () => {
  it("is closed to visitors, shop owners and shoppers", async () => {
    expect((await request(app).get("/api/v1/platform/feedback")).status).toBe(401);
    for (const token of [owner, shopper.token]) {
      expect((await as(token).get("/platform/feedback")).status).toBe(403);
      expect((await as(token).get("/platform/feedback/export.csv")).status).toBe(403);
      const id = (await mine())[0].id;
      expect((await as(token).get(`/platform/feedback/${id}`)).status).toBe(403);
      expect((await as(token).patch(`/platform/feedback/${id}`, { status: "done" })).status).toBe(403);
    }
    expect((await mine())[0].status).toBe("new");
  });

  it("lists, filters, searches and pages, with totals at the top", async () => {
    const all = await as(admin).get(`/platform/feedback?q=${marker}&limit=100`);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe((await mine()).length);
    expect(all.body.summary.total).toBeGreaterThanOrEqual(all.body.total);
    expect(all.body.summary.byStatus).toEqual(expect.objectContaining({ new: expect.any(Number), seen: expect.any(Number), done: expect.any(Number) }));
    expect(typeof all.body.summary.averageRating).toBe("number");
    // Newest first.
    const times = all.body.items.map((i: { createdAt: string }) => i.createdAt);
    expect([...times].sort().reverse()).toEqual(times);

    const praise = await as(admin).get(`/platform/feedback?q=${marker}&type=praise`);
    expect(praise.body.items.map((i: { message: string }) => i.message)).toEqual([`${marker} logged in shopper`]);
    expect(praise.body.items[0].accountEmail).toBe(`verify-fb-shopper-${suffix}@example.com`);
    expect((await as(admin).get(`/platform/feedback?q=${marker}&rating=1`)).body.items).toHaveLength(1);
    expect((await as(admin).get(`/platform/feedback?q=REPLY.ME`)).body.items.length).toBeGreaterThanOrEqual(1);

    const page1 = await as(admin).get(`/platform/feedback?q=${marker}&limit=2&offset=0`);
    const page2 = await as(admin).get(`/platform/feedback?q=${marker}&limit=2&offset=2`);
    expect(page1.body.items).toHaveLength(2);
    expect(page2.body.items[0].id).not.toBe(page1.body.items[0].id);

    const today = new Date().toISOString().slice(0, 10);
    expect((await as(admin).get(`/platform/feedback?q=${marker}&from=${today}&to=${today}`)).body.total).toBe(all.body.total);
    expect((await as(admin).get(`/platform/feedback?q=${marker}&to=2020-01-01`)).body.total).toBe(0);
    for (const bad of ["type=rant", "rating=9", "status=open", "from=yesterday", "limit=500", "sort=x"]) {
      expect((await as(admin).get(`/platform/feedback?${bad}`)).status).toBe(400);
    }
  });

  it("opens one message, sets its status and an internal note", async () => {
    const row = (await mine())[0];
    const one = await as(admin).get(`/platform/feedback/${row.id}`);
    expect(one.status).toBe(200);
    expect(one.body.id).toBe(row.id);

    const done = await as(admin).patch(`/platform/feedback/${row.id}`, { status: "done", adminNote: "Answered by email" });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ status: "done", adminNote: "Answered by email" });
    expect((await as(admin).get(`/platform/feedback?q=${marker}&status=done`)).body.items.map((i: { id: string }) => i.id)).toEqual([row.id]);

    expect((await as(admin).patch(`/platform/feedback/${row.id}`, { adminNote: "" })).body.adminNote).toBeNull();
    expect((await as(admin).patch(`/platform/feedback/${row.id}`, {})).status).toBe(400);
    expect((await as(admin).patch(`/platform/feedback/${row.id}`, { status: "archived" })).status).toBe(400);
    expect((await as(admin).patch(`/platform/feedback/${row.id}`, { status: "seen", userId: "someone" })).status).toBe(400);
    expect((await as(admin).get("/platform/feedback/no-such-feedback")).status).toBe(404);
    expect((await as(admin).patch("/platform/feedback/no-such-feedback", { status: "seen" })).status).toBe(404);
  });

  it("exports CSV that a spreadsheet cannot run as formulas", async () => {
    const formulas = [`=HYPERLINK("http://evil.example.com","${marker}")`, `+${marker} cmd`, `-${marker} 2+3`, `@${marker} SUM(A1)`, `  =${marker} spaced`];
    for (const message of formulas) expect((await send(valid({ message, type: "confusing", rating: 2 }))).status).toBe(201);
    const res = await as(admin).get(`/platform/feedback/export.csv?q=${marker}&type=confusing`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^text\/csv; charset=utf-8/);
    expect(res.headers["content-disposition"]).toMatch(/^attachment; filename="zyro-feedback-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers["cache-control"]).toBe("no-store");
    const lines = res.text.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Sent (UTC),Rating,Type,Status,Message,Contact email,Account email,Page,App version,Admin note,ID");
    expect(lines).toHaveLength(formulas.length + 1);
    const cells = lines.slice(1).map((l) => l.match(/^[^,]*,2,confusing,new,("(?:[^"]|"")*"|[^,]*)/)?.[1]);
    for (const cell of cells) {
      expect(cell).toBeDefined();
      const value = cell!.startsWith('"') ? cell!.slice(1, -1).replace(/""/g, '"') : cell!;
      expect(value.startsWith("'")).toBe(true);
    }
    expect(res.text).toContain(`"'=HYPERLINK(""http://evil.example.com"",""${marker}"")"`);
  });
});
