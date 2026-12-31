/**
 * Launch phase 8, against real Postgres, MongoDB and Redis: confirming and changing an account's email,
 * changing its password, who may see the orders placed as a guest, and setting a shop up, opening and
 * closing it. Email goes through a fake gateway.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let useEmail: typeof import("../../src/lib/email").setEmailGateway;
const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-${tag}-${suffix}@mail.zyro-tests.pk`;
const sent: { to: string; subject: string; text: string }[] = [];
const gateway = { send: async (m: { to: string; subject: string; text: string }) => void sent.push(m) };

type Method = "get" | "post" | "put" | "patch" | "delete";
const call = async (method: Method, path: string, opts: { token?: string; guest?: string; cookie?: string; body?: unknown } = {}) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (opts.token) r = r.set("Authorization", `Bearer ${opts.token}`);
  if (opts.guest) r = r.set("X-Guest-Session-Id", opts.guest);
  if (opts.cookie) r = r.set("Cookie", opts.cookie);
  const res = await (opts.body === undefined ? r : r.send(opts.body as object));
  return { status: res.status, body: res.body, cookie: ((res.headers["set-cookie"] ?? []) as unknown as string[]).find((c) => c.startsWith("refreshToken="))?.split(";")[0] };
};
/** The newest link sent to this address (it is sent after the answer). */
async function linkTo(to: string, count = 1): Promise<URL> {
  for (let i = 0; i < 60; i++) {
    const mails = sent.filter((m) => m.to === to && /verify-email/.test(m.text));
    if (mails.length >= count) return new URL(/https?:\/\/\S+/.exec(mails[mails.length - 1].text)![0]);
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`no link was sent to ${to}`);
}
const confirm = (link: URL) => call("post", "/auth/verify-email", { body: { token: link.searchParams.get("token") } });
const PASSWORD = "password123";
const shopper = async (tag: string, extra: object = {}) => (await call("post", "/auth/register-customer", { body: { email: mail(tag), password: PASSWORD, ...extra } })).body.accessToken as string;
const me = async (token: string) => (await call("get", "/users/me", { token })).body;

let id: string;
let owner: string;
const slug = `e2e-setup-${suffix}`;
const own = (method: Method, path: string, body?: unknown) => call(method, `/stores/${id}${path}`, { token: owner, body });
const step = (setup: { steps: { id: string; done: boolean }[] }, name: string) => setup.steps.find((s) => s.id === name)?.done;
const buy = async (who: { token?: string; guest?: string }, email?: string, phone = "03001234567") => {
  const { body } = await call("get", `/stores/${id}/products`);
  await call("post", `/stores/${id}/cart/items`, { ...who, body: { productId: body.data[0].id, quantity: 1 } });
  return call("post", `/stores/${id}/payments/orders`, { ...who, body: { method: "cod", name: "Ayesha Khan", phone, email, address: { line1: "12 Mall Road", city: "Lahore", country: "PK" } } });
};
const mine = async (token: string) => ((await call("get", `/stores/${id}/orders/mine`, { token })).body.data as { id: string }[]).map((o) => o.id);
let turn = 0;
const guest = () => ({ guest: `guest-session-${suffix}-${String(++turn).padStart(4, "0")}` });

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ setEmailGateway: useEmail } = await import("../../src/lib/email"));
  await (await import("../../src/lib/mongo")).connectMongo();
  useEmail(gateway);
  // Capitals in an email do not make another person.
  owner = (await call("post", "/auth/register", { body: { email: mail("owner").toUpperCase(), password: PASSWORD, storeName: "Setup shop", storeSlug: slug, currency: "PKR", open: false } })).body.accessToken;
  id = (await call("get", "/users/me/stores", { token: owner })).body[0].id;
});

afterAll(async () => {
  useEmail(undefined);
  await (await import("../../src/models/Product.model")).Product.deleteMany({ storeId: id });
  await db.tenant.deleteMany({ where: { id } });
  await db.user.deleteMany({ where: { email: { endsWith: `${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("setting a shop up", () => {
  it("starts closed when the sign-up page asks for it, and open when nothing is said", async () => {
    expect((await call("get", `/stores/${slug}`)).body.open).toBe(false);
    const other = await call("post", "/auth/register", { body: { email: mail("open"), password: PASSWORD, storeName: "Open shop", storeSlug: `${slug}-b` } });
    const otherId = (await call("get", "/users/me/stores", { token: other.body.accessToken })).body[0].id;
    expect((await call("get", `/stores/${otherId}`)).body.open).toBe(true);
    await db.tenant.delete({ where: { id: otherId } });
  });

  it("does not open until a shopper could buy something, and says what is missing", async () => {
    const setup = (await own("get", "/setup")).body;
    expect(setup).toMatchObject({ open: false, canOpen: false });
    expect(setup.steps.every((s: { done: boolean }) => !s.done)).toBe(true);
    const refused = await own("put", "/open", { open: true });
    expect(refused.status).toBe(409);
    expect(refused.body.detail).toBe("Before you open your shop, add a product and choose a way to be paid and confirm your email.");
  });

  it("asks for the email only where emails can be sent", async () => {
    useEmail(undefined);
    expect(step((await own("get", "/setup")).body, "email")).toBeUndefined();
    useEmail(gateway);
    expect(step((await own("get", "/setup")).body, "email")).toBe(false);
  });

  it("takes no order while closed, even from its owner, and lists nothing about it", async () => {
    await own("post", "/products", { title: "Mug", category: "Kitchen", actualPrice: 1000, stock: 200 });
    await own("patch", "/payments/settings", { codEnabled: true });
    const order = await buy(guest());
    expect(order.status).toBe(409);
    expect(order.body.detail).toMatch(/closed/);
    expect((await own("get", "/directory-listing")).body).toMatchObject({ listed: false, reason: expect.stringMatching(/closed/) });
    expect((await call("get", `/stores?q=${encodeURIComponent("Setup shop")}`)).body.stores.some((s: { id: string }) => s.id === id)).toBe(false);
  });

  it("opens once the steps are done; delivery is not one it must wait for", async () => {
    const confirmed = await confirm(await linkTo(mail("owner")));
    expect(confirmed.status).toBe(200);
    expect(confirmed.body).toEqual({ email: mail("owner") });
    const setup = (await own("get", "/setup")).body;
    expect(step(setup, "delivery")).toBe(false);
    expect(setup.canOpen).toBe(true);
    expect((await own("put", "/open", { open: true })).body.open).toBe(true);
    expect((await call("get", `/stores/${slug}`)).body.open).toBe(true);
    expect((await buy(guest())).status).toBe(201);
    expect((await own("get", "/directory-listing")).body.listed).toBe(true);
  });

  it("is the owner's alone", async () => {
    const token = await shopper("nosy");
    expect((await call("get", `/stores/${id}/setup`, { token })).status).toBe(403);
    expect((await call("put", `/stores/${id}/open`, { token, body: { open: false } })).status).toBe(403);
  });
});

describe("confirming an email", () => {
  it("works once per link, answers a second press the same, and a newer link retires the older", async () => {
    const token = await shopper("confirm", { storeId: id });
    expect(await me(token)).toMatchObject({ emailVerified: false, pendingEmail: null });
    const first = await linkTo(mail("confirm"));
    expect(first.pathname).toBe("/verify-email");
    expect(first.searchParams.get("store")).toBe(id);
    expect((await call("post", "/auth/resend-verification", { token })).status).toBe(202);
    const second = await linkTo(mail("confirm"), 2);
    expect((await confirm(first)).status).toBe(400);
    expect((await confirm(second)).status).toBe(200);
    expect((await confirm(second)).status).toBe(200);
    expect((await me(token)).emailVerified).toBe(true);
    expect((await call("post", "/auth/resend-verification", { token })).status).toBe(409);
  });

  it("refuses an expired or made-up link", async () => {
    await shopper("late");
    const link = await linkTo(mail("late"));
    await db.emailVerification.updateMany({ where: { email: mail("late") }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await confirm(link)).status).toBe(400);
    expect((await call("post", "/auth/verify-email", { body: { token: "x".repeat(43) } })).status).toBe(400);
  });

  it("keeps only the hash of a link", async () => {
    await shopper("hash");
    const raw = (await linkTo(mail("hash"))).searchParams.get("token")!;
    expect((await db.emailVerification.findFirstOrThrow({ where: { email: mail("hash") } })).tokenHash).not.toContain(raw);
  });
});

describe("the orders placed as a guest", () => {
  it("are not shown to an account that only typed the email at sign-up, and join it once it is confirmed", async () => {
    const before = (await buy(guest(), mail("ayesha"), "03005550001")).body.orderId;
    await own("get", "/customers");
    const token = await shopper("ayesha");
    const signedIn = (await buy({ token }, undefined, "03005550002")).body.orderId;
    expect(await mine(token)).toEqual([signedIn]);

    // Another guest order with that email still goes to the guest's own record.
    const after = (await buy(guest(), mail("ayesha"), "03005550001")).body.orderId;
    expect(await mine(token)).toEqual([signedIn]);

    await confirm(await linkTo(mail("ayesha")));
    expect((await mine(token)).sort()).toEqual([before, signedIn, after].sort());
    const records = await db.customer.findMany({ where: { tenantId: id, email: mail("ayesha") } });
    expect(records).toHaveLength(1);
    expect(records[0].phone).toBe("03005550001");
  });

  it("do not reach an account that signed up first with someone else's email", async () => {
    const token = await shopper("victim");
    const own = (await buy({ token }, undefined, "03005550003")).body.orderId;
    const theirs = (await buy(guest(), mail("victim"), "03005550004")).body.orderId;
    expect(await mine(token)).toEqual([own]);
    expect(await mine(token)).not.toContain(theirs);
  });
});

describe("changing the email", () => {
  it("needs the password, keeps the old email until the new one is confirmed, then tells the old one", async () => {
    const token = await shopper("old");
    const ask = (email: string, password = PASSWORD) => call("post", "/auth/change-email", { token, body: { email, password } });
    expect((await ask(mail("new"), "wrong-password")).status).toBe(400);
    expect((await ask(mail("owner"))).status).toBe(409);
    expect((await ask(mail("old"))).status).toBe(409);
    expect((await ask(mail("new"))).status).toBe(202);
    expect(await me(token)).toMatchObject({ email: mail("old"), pendingEmail: mail("new") });

    await confirm(await linkTo(mail("new")));
    expect(await me(token)).toMatchObject({ email: mail("new"), emailVerified: true, pendingEmail: null });
    expect(sent.some((m) => m.to === mail("old") && m.subject === "Your ZYRO email was changed")).toBe(true);
    expect((await call("post", "/auth/login", { body: { email: mail("old"), password: PASSWORD } })).status).toBe(401);
    expect((await call("post", "/auth/login", { body: { email: mail("new").toUpperCase(), password: PASSWORD } })).status).toBe(200);
  });

  it("refuses the link when someone else took the address in the meantime", async () => {
    const token = await shopper("slow");
    await call("post", "/auth/change-email", { token, body: { email: mail("wanted"), password: PASSWORD } });
    const link = await linkTo(mail("wanted"));
    await shopper("wanted");
    expect((await confirm(link)).status).toBe(409);
    expect((await me(token)).email).toBe(mail("slow"));
  });
});

describe("your account", () => {
  it("changes the password with the current one, and signs out every other device but this one", async () => {
    await shopper("pass");
    const signIn = (password: string) => call("post", "/auth/login", { body: { email: mail("pass"), password } });
    const [here, there] = [await signIn(PASSWORD), await signIn(PASSWORD)];
    const change = (currentPassword: string, newPassword: string) => call("post", "/auth/change-password", { token: here.body.accessToken, cookie: here.cookie, body: { currentPassword, newPassword } });
    expect((await change("wrong-password", "another-password")).status).toBe(400);
    expect((await change(PASSWORD, "short")).status).toBe(400);
    expect((await change(PASSWORD, "another-password")).status).toBe(204);
    expect((await call("post", "/auth/refresh", { cookie: there.cookie })).status).toBe(401);
    expect((await call("post", "/auth/refresh", { cookie: here.cookie })).status).toBe(200);
    expect((await signIn(PASSWORD)).status).toBe(401);
    expect((await signIn("another-password")).status).toBe(200);
  });

  it("changes the name, and an empty one removes it", async () => {
    const token = await shopper("name");
    expect((await call("patch", "/users/me", { token, body: { name: "  Ayesha  " } })).body.name).toBe("Ayesha");
    expect((await call("patch", "/users/me", { token, body: { name: "" } })).body.name).toBeNull();
  });

  it("counts a password reset as a confirmed email", async () => {
    const token = await shopper("reset");
    await call("post", "/auth/forgot-password", { body: { email: mail("reset") } });
    let link: string | undefined;
    for (let i = 0; i < 60 && !link; i++) {
      link = sent.find((m) => m.to === mail("reset") && /reset-password/.test(m.text))?.text.match(/token=([\w-]+)/)?.[1];
      await new Promise((r) => setTimeout(r, 25));
    }
    expect((await call("post", "/auth/reset-password", { body: { token: link, password: "another-password" } })).status).toBe(200);
    expect((await me(token)).emailVerified).toBe(true);
  });
});
