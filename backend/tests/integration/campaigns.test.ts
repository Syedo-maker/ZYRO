/** Emails to customers (launch plan, phase 6): only people who agreed, once each, within the plan, and one link stops them. */
import { randomUUID } from "crypto";
import type { EmailMessage } from "../../src/lib/email";
import { api, makeProduct, makeShop, testDb, testMail, useTestApp, type TestShop } from "../helpers/shop";

useTestApp();

let shop: TestShop;
let mug: string;
let inbox: EmailMessage[] = [];
let refuse: (to: string) => boolean = () => false;
let sendAll: typeof import("../../src/modules/campaigns/campaign.sender").sendCampaignEmails;

const at = (path = "") => `/stores/${shop.storeId}/campaigns${path}`;
const own = (method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown) => api(method, path, { token: shop.token, body });
const write = async (body: object = {}) => (await own("POST", at(), { subject: "Eid is here", body: "New mugs are in.\n\nCome and see.", ...body })).json;
async function buy(who: { email: string; phone: string; offers?: boolean }, token?: string) {
  const as = token ? { token } : { guest: `guest-${randomUUID()}` };
  await api("POST", `/stores/${shop.storeId}/cart/items`, { ...as, body: { productId: mug, quantity: 1 } });
  const r = await api("POST", `/stores/${shop.storeId}/payments/orders`, { ...as, body: { method: "cod", name: "Buyer", address: { line1: "House 1, Street 2", city: "Lahore", country: "PK" }, ...who } });
  expect(r.status).toBe(201);
  return r.json.orderId as string;
}
const customer = async (email: string) => testDb().customer.findFirstOrThrow({ where: { tenantId: shop.storeId, email } });
const linkIn = (m: EmailMessage) => /unsubscribe\?t=([\w.-]+)/.exec(m.text)![1];

beforeAll(async () => {
  const { setEmailGateway } = await import("../../src/lib/email");
  setEmailGateway({
    send: async (m) => {
      if (refuse(m.to)) throw new Error("mailbox on fire");
      inbox.push(m);
    },
  });
  ({ sendCampaignEmails: sendAll } = await import("../../src/modules/campaigns/campaign.sender"));
  shop = await makeShop("campaigns", { codEnabled: true });
  await testDb().user.updateMany({ where: { email: shop.email }, data: { emailVerifiedAt: new Date() } });
  await own("PATCH", `/stores/${shop.storeId}`, { name: "Mug House" });
  mug = await makeProduct(shop, { title: "Mug", price: 500, stock: 100 });
  await buy({ email: testMail("yes"), phone: "03007770001", offers: true });
  await buy({ email: testMail("no"), phone: "03007770002" });
  await buy({ email: testMail("twice"), phone: "03007770003", offers: true });
  await buy({ email: testMail("twice"), phone: "03007770003" });
}, 60_000);
beforeEach(() => {
  inbox = [];
  refuse = () => false;
});
afterAll(async () => (await import("../../src/lib/email")).setEmailGateway(undefined));

it("knows who agreed, by group", async () => {
  await testDb().customer.update({ where: { id: (await customer(testMail("yes"))).id }, data: { tags: ["VIP"] } });
  const g = (await own("GET", at("/groups"))).json;
  expect(g).toMatchObject({ allowance: { used: 0, limit: 1000 }, emailReady: true });
  expect(Object.fromEntries(g.groups.map((x: { audience: string; people: number }) => [x.audience, x.people]))).toEqual({ all: 2, repeat: 1, away: 0, "tag:VIP": 1 });
});

it("goes once to each person who agreed, with the shop's name, the code and a link that stops it", async () => {
  const code = (await own("POST", `/stores/${shop.storeId}/discount-codes`, { code: "EID20", type: "percentage", value: 20 })).json;
  const draft = await write({ discountCodeId: code.id });
  expect(draft).toMatchObject({ status: "draft", discountCode: "EID20", results: null });
  const sends = await Promise.all([own("POST", at(`/${draft.id}/send`)), own("POST", at(`/${draft.id}/send`))]);
  expect(sends.map((r) => r.status).sort()).toEqual([200, 409]);
  await Promise.all([sendAll(), sendAll()]);

  const to = inbox.filter((m) => m.subject === "Eid is here").map((m) => m.to);
  expect(to.sort()).toEqual([testMail("twice"), testMail("yes")].sort());
  const mail = inbox.find((m) => m.to === testMail("yes"))!;
  expect(mail.text).toContain("20% off with the code EID20");
  expect(mail.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  expect((await own("GET", at(`/${draft.id}`))).json).toMatchObject({ status: "sent", results: { recipients: 2, sent: 2, failed: 0, orders: 0 } });
  expect((await own("PUT", at(`/${draft.id}`), { subject: "x", body: "y" })).status).toBe(409);
  expect((await own("DELETE", at(`/${draft.id}`))).status).toBe(409);

  // What its readers order in the week after counts for it; other people's orders do not.
  await buy({ email: testMail("yes"), phone: "03007770001" });
  await buy({ email: testMail("no"), phone: "03007770002" });
  expect((await own("GET", at())).json.data[0].results).toMatchObject({ orders: 1, sales: 500 });
  expect((await own("GET", at("/groups"))).json.allowance.used).toBe(2);
});

it("someone who unsubscribes gets no more, even from a campaign already on its way, and the shop cannot undo it", async () => {
  const first = await write({ subject: "One" });
  await own("POST", at(`/${first.id}/send`));
  await sendAll();
  const t = linkIn(inbox.find((m) => m.to === testMail("yes"))!);
  expect((await api("GET", `/unsubscribe?t=${t}`)).json).toMatchObject({ unsubscribed: false });

  const second = await write({ subject: "Two" });
  await own("POST", at(`/${second.id}/send`));
  expect((await api("POST", `/unsubscribe?t=${t}`)).json.unsubscribed).toBe(true);
  inbox = [];
  await sendAll();
  expect(inbox.map((m) => m.to)).toEqual([testMail("twice")]);

  const { id } = await customer(testMail("yes"));
  expect((await own("GET", `/stores/${shop.storeId}/customers/${id}`)).json.offers).toBe("stopped");
  expect((await own("PATCH", `/stores/${shop.storeId}/customers/${id}`, { offers: true })).status).toBe(409);
  // Nor can someone who types their address at checkout.
  await buy({ email: testMail("yes"), phone: "03007770001", offers: true });
  expect((await customer(testMail("yes"))).offersStoppedAt).not.toBeNull();
  // They can, with their own link.
  await api("DELETE", `/unsubscribe?t=${t}`);
  expect((await own("GET", `/stores/${shop.storeId}/customers/${id}`)).json.offers).toBe("agreed");
  expect((await api("GET", `/unsubscribe?t=${t.slice(0, -2)}xx`)).status).toBe(400);
});

it("one unsubscribe link stops both cart reminders and offers", async () => {
  const token = (await api("POST", "/auth/register-customer", { body: { email: testMail("member"), password: "password123" } })).json.accessToken;
  await buy({ email: testMail("member"), phone: "03007770009", offers: true }, token);
  const row = await customer(testMail("member"));
  const { unsubscribeToken, unsubscribeService } = await import("../../src/modules/cart-recovery/unsubscribe.service");
  await api("POST", `/unsubscribe?t=${unsubscribeToken(shop.storeId, row.userId!)}`);
  expect((await customer(testMail("member"))).offersStoppedAt).not.toBeNull();
  // Logged in, their own tick at checkout starts both again.
  await buy({ email: testMail("member"), phone: "03007770009", offers: true }, token);
  expect((await customer(testMail("member"))).offersStoppedAt).toBeNull();
  expect(await unsubscribeService.isOptedOut(shop.storeId, row.userId!)).toBe(false);
});

it("the shop can record a yes, and a new address needs a new one", async () => {
  const made = await own("POST", `/stores/${shop.storeId}/customers`, { name: "Counter", email: testMail("counter"), offers: true });
  expect(made.json.offers).toBe("agreed");
  const path = `/stores/${shop.storeId}/customers/${made.json.id}`;
  expect((await own("PATCH", path, { email: testMail("counter2") })).json.offers).toBe("none");
  expect((await own("PATCH", path, { offers: true })).json.offers).toBe("agreed");
  expect((await own("PATCH", path, { offers: false })).json.offers).toBe("none");
});

it("stays inside the month's allowance: all of it goes, or none", async () => {
  await testDb().tenant.update({ where: { id: shop.storeId }, data: { plan: "FREE" } });
  const { PLANS } = await import("../../src/lib/plans");
  const was = PLANS.FREE.marketingEmailsPerMonth;
  PLANS.FREE.marketingEmailsPerMonth = (await own("GET", at("/groups"))).json.allowance.used + 1;
  const draft = await write({ subject: "Too many" });
  const r = await own("POST", at(`/${draft.id}/send`));
  expect([r.status, r.json.upgrade?.requiredPlan]).toEqual([402, "Pro"]);
  expect((await own("GET", at(`/${draft.id}`))).json.status).toBe("draft");
  PLANS.FREE.marketingEmailsPerMonth = was;
  await testDb().tenant.update({ where: { id: shop.storeId }, data: { plan: "BUSINESS" } });
});

it("tries again when the provider refuses, and gives up in the end", async () => {
  refuse = (to) => to === testMail("twice");
  const draft = await write({ subject: "Bumpy", audience: "repeat" });
  await own("POST", at(`/${draft.id}/send`));
  let now = Date.now();
  for (let i = 0; i < 5; i++) await sendAll(new Date((now += 3 * 3_600_000)));
  const after = (await own("GET", at(`/${draft.id}`))).json;
  expect(after).toMatchObject({ status: "sent", results: { failed: 1 } });
});

it("refuses what would go wrong, and shows a preview with everything escaped", async () => {
  expect((await own("POST", at(), { subject: "Two\nlines", body: "x" })).status).toBe(400);
  expect((await own("POST", at(), { subject: "x", body: "y", discountCodeId: "nope" })).status).toBe(404);
  const nobody = await write({ audience: "tag:Nobody" });
  expect((await own("POST", at(`/${nobody.id}/send`))).status).toBe(400);
  const { html } = (await own("POST", at("/preview"), { subject: "<b>Hi</b>", body: "a & b" })).json;
  expect(html).toContain("&lt;b&gt;Hi&lt;/b&gt;");
  await own("POST", at(`/${nobody.id}/test`));
  expect(inbox.map((m) => [m.to, m.subject])).toEqual([[shop.email, "Test: Eid is here"]]);
  expect((await own("DELETE", at(`/${nobody.id}`))).status).toBe(204);

  const other = await makeShop("campaigns-b");
  const mine = await write();
  expect((await api("GET", at(`/${mine.id}`), { token: other.token })).status).toBe(403);
  expect((await api("GET", `/stores/${other.storeId}/campaigns/${mine.id}`, { token: other.token })).status).toBe(404);
  await testDb().tenant.update({ where: { id: shop.storeId }, data: { isOpen: false } });
  expect((await own("POST", at(`/${mine.id}/send`))).status).toBe(409);
});
