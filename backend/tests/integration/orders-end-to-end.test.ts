/**
 * Launch phase 2, against real Postgres, MongoDB and Redis: shipping apart from payment, part shipments,
 * part refunds, cancelling an unpaid order, history, notes and tags, draft orders, return requests, the
 * public tracking page, customers, search, CSV, and the email each step sends exactly once. The money and
 * stock steps are also tried by two people at the same moment.
 */
process.env.RATE_LIMIT_ENABLED = "false";

import request from "supertest";
import type { Express } from "express";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let createOrder: typeof import("../../src/modules/commerce/order.service").createOrder;
let tenantContext: typeof import("../../src/lib/tenantContext").tenantContext;
let sendDueEmails: typeof import("../../src/modules/messages/outbox.service").sendDueEmails;
let setEmailGateway: typeof import("../../src/lib/email").setEmailGateway;
let Product: typeof import("../../src/models/Product.model").Product;

const suffix = Date.now().toString(36);
const mail = (tag: string) => `e2e-${tag}-${suffix}@mail.zyro-tests.pk`;
const storeIds: string[] = [];
const stripe: { key: string; cents?: number }[] = [];
let stripeFails: Error | null = null;
let outbox: { to: string; subject: string; text: string; html?: string; replyTo?: string; fromName?: string }[] = [];
let mailFails = false;

const call = async (method: "get" | "post" | "put" | "patch" | "delete", path: string, token?: string, body?: unknown) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (token) r = r.set("Authorization", `Bearer ${token}`);
  const res = await (body === undefined ? r : r.send(body as object));
  return { status: res.status, body: res.body, text: res.text };
};

async function merchant(tag: string) {
  const reg = await call("post", "/auth/register", undefined, { email: mail(tag), password: "password123", storeName: `Shop ${tag}`, storeSlug: `e2e-${tag}-${suffix}`, currency: "PKR" });
  const token = reg.body.accessToken as string;
  const id = (await call("get", "/users/me/stores", token)).body[0].id as string;
  storeIds.push(id);
  const s = (method: Parameters<typeof call>[0], path: string, body?: unknown, as = token) => call(method, `/stores/${id}${path}`, as, body);
  return { token, id, s, userId: reg.body.user.id as string };
}

let A: Awaited<ReturnType<typeof merchant>>;
let B: Awaited<ReturnType<typeof merchant>>;
let shirt: string;
let cap: string;
let n = 0;

const stock = async (productId: string) => (await db.inventoryLevel.findFirst({ where: { tenantId: A.id, productId } }))!.quantity;
type Method = "STRIPE" | "COD" | "BANK_TRANSFER";
/** Shirts at 1,000 and caps at 333.33 with 200 shipping, less an optional discount. */
async function order(method: Method, qty: { shirt?: number; cap?: number }, opts: { discount?: number; email?: string; phone?: string; name?: string } = {}) {
  const items = [...(qty.shirt ? [{ productId: shirt, quantity: qty.shirt }] : []), ...(qty.cap ? [{ productId: cap, quantity: qty.cap }] : [])];
  const cents = (qty.shirt ?? 0) * 100000 + (qty.cap ?? 0) * 33333 + 20000 - (opts.discount ?? 0) * 100;
  const paid = method === "STRIPE";
  const email = opts.email ?? mail("buyer");
  return tenantContext.run(A.id, () =>
    createOrder({
      tenantId: A.id,
      channel: "ONLINE",
      guestEmail: email,
      items,
      shippingAmount: 200,
      discount: opts.discount ? { type: "FIXED", value: opts.discount } : null,
      status: paid ? "PAID" : "PENDING",
      shipping: { name: opts.name ?? "Ayesha Khan", address: { line1: "12 Mall Road", line2: null, city: "Lahore", state: null, postalCode: null, country: "PK", phone: opts.phone ?? "0300 1234567" } },
      payments: [{ method, amount: cents / 100, status: paid ? "SUCCEEDED" : "PENDING", ...(paid ? { stripePaymentIntentId: `pi_${suffix}_${++n}` } : {}) }],
    })
  );
}
const view = async (id: string) => (await A.s("get", `/orders/${id}`)).body;
const line = (o: any, title: string) => o.items.find((i: any) => i.productTitleSnapshot === title);
const kinds = async (orderId: string) => (await db.outboxEmail.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } })).map((e) => e.kind).sort();
const codes = (rs: { status: number }[]) => rs.map((r) => r.status).sort();

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  ({ createOrder } = await import("../../src/modules/commerce/order.service"));
  ({ tenantContext } = await import("../../src/lib/tenantContext"));
  ({ sendDueEmails } = await import("../../src/modules/messages/outbox.service"));
  ({ setEmailGateway } = await import("../../src/lib/email"));
  ({ Product } = await import("../../src/models/Product.model"));
  await (await import("../../src/lib/mongo")).connectMongo();
  const { setStripeGateway } = await import("../../src/lib/stripe");
  setStripeGateway({
    async refundPaymentIntent(_pi: string, key: string, cents?: number) {
      if (stripeFails) throw stripeFails;
      stripe.push({ key, cents });
      return { id: `re_${key}` };
    },
  } as never);
  setEmailGateway({
    async send(m) {
      if (mailFails) throw new Error("mail provider down");
      outbox.push(m);
    },
  });
  // Left over from other files in this worker's database.
  await db.outboxEmail.deleteMany({});
  A = await merchant("a");
  B = await merchant("b");
  const add = async (title: string, price: number) => (await A.s("post", "/products", { title, price, stock: 500, category: "clothes" })).body.id as string;
  shirt = await add("Shirt", 1000);
  cap = await add("Cap", 333.33);
});

afterAll(async () => {
  setEmailGateway(undefined);
  (await import("../../src/lib/stripe")).setStripeGateway(undefined as never);
  await Product.deleteMany({ storeId: { $in: storeIds } });
  await db.tenant.deleteMany({ where: { id: { in: storeIds } } });
  await db.user.deleteMany({ where: { email: { endsWith: `${suffix}@mail.zyro-tests.pk` } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("cancelling an order nobody paid for", () => {
  it("closes the payment and returns the stock, once, however many people press it", async () => {
    const before = await stock(shirt);
    const o = await order("BANK_TRANSFER", { shirt: 3 });
    expect(await stock(shirt)).toBe(before - 3);
    const rs = await Promise.all([1, 2, 3].map(() => A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" })));
    expect(codes(rs)).toEqual([200, 409, 409]);
    expect(await stock(shirt)).toBe(before);
    const v = await view(o.id);
    expect(v).toMatchObject({ status: "cancelled", paymentStatus: "none", refundedAmount: 0 });
    expect(v.payments[0].status).toBe("failed");
    expect(v.events.map((e: any) => e.type)).toEqual(["cancelled", "placed"]);
    expect(v.events[0].by).toBe(mail("a"));
  });

  it("a receipt cannot be accepted for a cancelled order, whichever comes first", async () => {
    for (let i = 0; i < 4; i++) {
      const before = await stock(shirt);
      const o = await order("BANK_TRANSFER", { shirt: 1 });
      const proof = await db.paymentProof.create({ data: { tenantId: A.id, orderId: o.id, imageUrl: `receipts/${A.id}/00000000-0000-4000-8000-000000000000.png`, declaredAmount: 1200, findings: [] } });
      const [cancelled, accepted] = await Promise.all([
        A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" }),
        call("post", `/stores/${A.id}/payments/proofs/${proof.id}/review`, A.token, { decision: "accept" }),
      ]);
      const v = await view(o.id);
      // Accepting first makes it a paid order, whose cancellation then refunds it: either way the books agree.
      if (accepted.status === 200) expect(["paid", "cancelled"]).toContain(v.status);
      else expect(v).toMatchObject({ status: "cancelled", paymentStatus: "none" });
      expect(cancelled.status === 200).toBe(v.status === "cancelled");
      expect(await stock(shirt)).toBe(v.status === "cancelled" ? before : before - 1);
    }
  });

  it("collecting the cash and cancelling at the same moment: one of them happens", async () => {
    const before = await stock(shirt);
    const o = await order("COD", { shirt: 1 });
    const rs = await Promise.all([A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" }), A.s("post", `/payments/cod/orders/${o.id}/outcome`, { outcome: "collected" })]);
    expect(codes(rs)).toEqual([200, 409]);
    const v = await view(o.id);
    expect(await stock(shirt)).toBe(v.status === "cancelled" ? before : before - 1);
  });
});

describe("cash on delivery", () => {
  it("ships before the cash is in, waits for it, then completes", async () => {
    const o = await order("COD", { shirt: 1 });
    expect((await A.s("get", "/orders?view=to_ship&limit=100")).body.data.map((x: any) => x.id)).toContain(o.id);
    const shipped = await A.s("post", `/orders/${o.id}/shipments`, { carrier: "TCS", trackingNumber: "TCS-1" });
    expect(shipped.body).toMatchObject({ status: "pending", fulfilment: "shipped", paymentStatus: "unpaid" });
    expect((await A.s("get", "/orders?view=shipped&limit=100")).body.data.map((x: any) => x.id)).toContain(o.id);
    expect((await A.s("get", "/orders?view=to_ship&limit=100")).body.data.map((x: any) => x.id)).not.toContain(o.id);
    expect((await A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" })).status).toBe(409);
    const waiting = (await A.s("get", "/payments/cod/pending")).body.find((x: any) => x.orderId === o.id);
    expect(waiting.fulfilment).toBe("shipped");
    expect((await A.s("post", `/payments/cod/orders/${o.id}/outcome`, { outcome: "collected" })).status).toBe(200);
    expect(await view(o.id)).toMatchObject({ status: "completed", fulfilment: "delivered", paymentStatus: "paid" });
  });

  it("a refused parcel comes back to stock and its shipment is closed", async () => {
    const before = await stock(shirt);
    const o = await order("COD", { shirt: 2 });
    await A.s("post", `/orders/${o.id}/shipments`, {});
    await A.s("post", `/payments/cod/orders/${o.id}/outcome`, { outcome: "refused" });
    const v = await view(o.id);
    expect(v.status).toBe("cancelled");
    expect(v.shipments[0].status).toBe("cancelled");
    expect(await stock(shirt)).toBe(before);
  });

  it("an unpaid transfer cannot be shipped", async () => {
    const o = await order("BANK_TRANSFER", { shirt: 1 });
    expect((await A.s("post", `/orders/${o.id}/shipments`, {})).status).toBe(409);
  });
});

describe("one order, sent in parts and refunded in parts", () => {
  it("keeps units, money, stock and status right at every step", async () => {
    const [shirts, caps] = [await stock(shirt), await stock(cap)];
    // 3 shirts and 2 caps: 3,666.66 less 100, plus 200 shipping = 3,766.66
    const o = await order("STRIPE", { shirt: 3, cap: 2 }, { discount: 100 });
    let v = await view(o.id);
    const [S, C] = [line(v, "Shirt").id, line(v, "Cap").id];

    v = (await A.s("post", `/orders/${o.id}/shipments`, { carrier: "Leopards", trackingNumber: "LP-9", items: [{ orderItemId: S, quantity: 2 }] })).body;
    expect(v).toMatchObject({ status: "paid", fulfilment: "partial" });
    expect(line(v, "Shirt")).toMatchObject({ shippedQuantity: 2, toShipQuantity: 1, refundableUnshipped: 1, refundableShipped: 2 });
    expect((await A.s("post", `/orders/${o.id}/shipments`, { items: [{ orderItemId: S, quantity: 2 }] })).status).toBe(409);
    expect((await A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" })).status).toBe(409);

    // The caps are out of stock after all: refund both before they are sent.
    const items = [{ orderItemId: C, quantity: 2 }];
    const preview = (await A.s("post", `/orders/${o.id}/refund/preview`, { items })).body;
    // 666.66 less its share of the 100 discount (18.18) = 648.48
    expect(preview).toMatchObject({ items: 648.48, amount: 648.48, shipping: 200, remaining: 3766.66, currency: "PKR" });
    v = (await A.s("post", `/orders/${o.id}/refund`, { items, reason: "Out of stock" })).body;
    expect(v).toMatchObject({ status: "paid", paymentStatus: "partially_refunded", refundedAmount: 648.48, fulfilment: "partial" });
    expect(stripe.at(-1)!.cents).toBe(64848);
    expect(await stock(cap)).toBe(caps);
    expect(v.refunds[0].items).toEqual([{ title: "Cap", quantity: 2 }]);

    // The last shirt leaves: nothing is left to send, so the paid order is fulfilled.
    v = (await A.s("post", `/orders/${o.id}/shipments`, {})).body;
    expect(v).toMatchObject({ status: "fulfilled", fulfilment: "shipped" });
    expect(v.shipments[1].items).toEqual([{ orderItemId: S, title: "Shirt", quantity: 1 }]);

    // One shirt comes back and is kept aside, not restocked by default.
    v = (await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: S, quantity: 1 }] })).body;
    expect(await stock(shirt)).toBe(shirts - 3);
    expect(line(v, "Shirt")).toMatchObject({ returnedQuantity: 1, refundableShipped: 2, refundableUnshipped: 0 });

    // More than what is left is refused; everything that is left settles to the exact total.
    expect((await A.s("post", `/orders/${o.id}/refund`, { amount: 5000 })).status).toBe(409);
    expect((await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: S, quantity: 3 }] })).status).toBe(409);
    v = (await A.s("post", `/orders/${o.id}/refund`, { restock: true })).body;
    expect(v).toMatchObject({ status: "refunded", paymentStatus: "refunded", refundedAmount: 3766.66, paidAmount: 3766.66 });
    expect(await stock(shirt)).toBe(shirts - 1);
    expect(stripe.slice(-3).reduce((s, r) => s + r.cents!, 0)).toBe(376666);
    expect((await A.s("post", `/orders/${o.id}/refund`, { amount: 1 })).status).toBe(409);
  });

  it("refunds an amount alone: no goods, no stock, no change of status", async () => {
    const o = await order("STRIPE", { shirt: 1 });
    const before = await stock(shirt);
    const v = (await A.s("post", `/orders/${o.id}/refund`, { amount: 150.5, reason: "Late" })).body;
    expect(v).toMatchObject({ status: "paid", fulfilment: "unshipped", refundedAmount: 150.5 });
    expect(await stock(shirt)).toBe(before);
    expect(line(v, "Shirt").returnedQuantity).toBe(0);
  });

  it("every unit refunded before it left: nothing is waiting to ship", async () => {
    const o = await order("STRIPE", { shirt: 1 });
    const v0 = await view(o.id);
    const v = (await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: v0.items[0].id, quantity: 1 }] })).body;
    // The delivery charge was kept, so the order is not refunded in full.
    expect(v).toMatchObject({ refundedAmount: 1000, paymentStatus: "partially_refunded", fulfilment: "not_needed" });
    expect((await A.s("get", "/orders?view=to_ship&limit=100")).body.data.map((x: any) => x.id)).not.toContain(o.id);
  });

  it("a packed parcel loses the units that are refunded", async () => {
    const o = await order("STRIPE", { shirt: 2, cap: 1 });
    const v0 = (await A.s("post", `/orders/${o.id}/shipments`, { status: "pending", carrier: "TCS" })).body;
    const v = (await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: line(v0, "Cap").id, quantity: 1 }, { orderItemId: line(v0, "Shirt").id, quantity: 1 }] })).body;
    expect(v.shipments[0].items.map((i: any) => [i.title, i.quantity])).toEqual([["Shirt", 1]]);
    const sent = (await A.s("patch", `/orders/${o.id}/shipments/${v.shipments[0].id}`, { status: "shipped" })).body;
    expect(sent).toMatchObject({ status: "fulfilled", fulfilment: "shipped" });
  });

  it("two people at once never refund or ship more than there is", async () => {
    const o = await order("STRIPE", { shirt: 2 });
    const S = (await view(o.id)).items[0].id;
    const calls = stripe.length;
    const refunds = await Promise.all([1, 2, 3].map((k) => A.s("post", `/orders/${o.id}/refund`, { amount: 900 + k })));
    // 903 + 902 is still under the 2,200 paid, but only one refund runs at a time.
    expect(refunds.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    const v = await view(o.id);
    expect(v.refundedAmount).toBeLessThanOrEqual(2200);
    expect(stripe.slice(calls).reduce((s, r) => s + r.cents!, 0)).toBe(Math.round(v.refundedAmount * 100));

    const ships = await Promise.all([1, 2, 3].map(() => A.s("post", `/orders/${o.id}/shipments`, { items: [{ orderItemId: S, quantity: 2 }] })));
    expect(codes(ships)).toEqual([201, 409, 409]);
    const units = await db.shipmentItem.aggregate({ where: { orderItemId: S }, _sum: { quantity: true } });
    expect(units._sum.quantity).toBe(2);
  });

  it("a card refund with no answer is finished later, with the same key, and blocks everything else", async () => {
    const o = await order("STRIPE", { shirt: 1 });
    stripeFails = new Error("timeout");
    expect((await A.s("post", `/orders/${o.id}/refund`, { amount: 100 })).status).toBe(503);
    const v = await view(o.id);
    expect(v).toMatchObject({ refundInProgress: { amount: 100 }, refundedAmount: 0, status: "paid" });
    expect((await A.s("post", `/orders/${o.id}/refund`, { amount: 200 })).status).toBe(409);
    expect((await A.s("post", `/orders/${o.id}/shipments`, {})).status).toBe(409);
    expect((await A.s("patch", `/orders/${o.id}/status`, { status: "cancelled" })).status).toBe(409);
    stripeFails = null;
    const done = await A.s("post", `/orders/${o.id}/refund/resume`);
    expect(done.body).toMatchObject({ refundInProgress: null, refundedAmount: 100 });
    expect((await A.s("post", `/orders/${o.id}/refund/resume`)).status).toBe(409);

    // A clear no from the card provider is not a refund in progress: another one can be tried at once.
    stripeFails = Object.assign(new Error("Charge is disputed"), { type: "StripeInvalidRequestError" });
    const refused = await A.s("post", `/orders/${o.id}/refund`, { amount: 100 });
    stripeFails = null;
    expect(refused.status).toBe(409);
    expect(refused.body.detail).toContain("disputed");
    expect((await A.s("post", `/orders/${o.id}/refund`, { amount: 50 })).status).toBe(200);
  });

  it("the monthly counters and Reports agree with the refunds", async () => {
    const { usageService } = await import("../../src/modules/usage/usage.service");
    const month = new Date().toISOString().slice(0, 7);
    const [kept, recounted] = await tenantContext.run(A.id, async () => [await usageService.month(A.id, month), await usageService.recount(A.id, month)]);
    expect(kept).toEqual(recounted);
    const refunds = await db.refund.aggregate({ where: { tenantId: A.id }, _sum: { amount: true } });
    expect(kept.refundTotal).toBe(Number(refunds._sum.amount));
  });
});

describe("history, notes, tags, bulk actions and CSV", () => {
  it("notes and tags are the shop's own", async () => {
    const o = await order("COD", { shirt: 1 });
    await A.s("post", `/orders/${o.id}/notes`, { message: "Call before 5 pm" });
    const v = (await A.s("put", `/orders/${o.id}/tags`, { tags: ["Gift", "gift", "Eid"] })).body;
    expect(v.tags).toEqual(["Gift", "Eid"]);
    expect(v.events[0]).toMatchObject({ type: "note", message: "Call before 5 pm", by: mail("a") });
    expect((await A.s("get", "/orders?tag=Eid")).body.data.map((x: any) => x.id)).toEqual([o.id]);
    expect((await A.s("get", "/orders/tags")).body.tags).toEqual(["Eid", "Gift"]);
    expect((await call("post", `/stores/${A.id}/orders/${o.id}/notes`, B.token, { message: "x" })).status).toBe(403);
    expect((await B.s("post", `/orders/${o.id}/notes`, { message: "x" })).status).toBe(404);
  });

  it("ships the ones it can and explains the rest", async () => {
    const good = await order("STRIPE", { shirt: 1 });
    const unpaid = await order("BANK_TRANSFER", { shirt: 1 });
    const res = (await A.s("post", "/orders/bulk", { action: "ship", orderIds: [good.id, unpaid.id, "nope"] })).body;
    expect(res.done).toBe(1);
    expect(res.failed.map((f: any) => f.orderNumber)).toEqual([unpaid.orderNumber, null]);
    expect((await A.s("post", "/orders/bulk", { action: "add_tag", tag: "Monday", orderIds: [good.id, unpaid.id] })).body.done).toBe(2);
    expect((await A.s("post", "/orders/bulk", { action: "remove_tag", tag: "monday", orderIds: [good.id] })).body.done).toBe(1);
    expect((await A.s("get", "/orders?tag=Monday")).body.pagination.total).toBe(1);
  });

  it("exports what the filter shows, with nothing a spreadsheet would run", async () => {
    await order("COD", { shirt: 1 }, { name: "=HYPERLINK(1)", email: mail("csv") });
    const res = await A.s("get", `/orders/export?q=${encodeURIComponent(mail("csv"))}`);
    expect(res.text.trim().split("\r\n")).toHaveLength(2);
    expect(res.text).toContain("'=HYPERLINK(1)");
    expect(res.text).toContain("1 x Shirt");
  });
});

describe("emails", () => {
  it("every step sends the right one, once, even after a failure", async () => {
    await A.s("put", "/contact", { contactEmail: mail("help"), contactPhone: "042 111 222 333" });
    await db.outboxEmail.deleteMany({ where: { tenantId: A.id } });
    const o = await order("STRIPE", { shirt: 2 });
    const S = (await view(o.id)).items[0].id;
    const p = (await A.s("post", `/orders/${o.id}/shipments`, { carrier: "TCS", trackingNumber: "T1", items: [{ orderItemId: S, quantity: 1 }] })).body.shipments[0];
    await A.s("patch", `/orders/${o.id}/shipments/${p.id}`, { status: "delivered" });
    await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: S, quantity: 1 }] });
    expect(await kinds(o.id)).toEqual(["delivered", "new_order", "order_placed", "refunded", "shipped"]);

    outbox = [];
    mailFails = true;
    await sendDueEmails();
    expect(outbox).toHaveLength(0);
    mailFails = false;
    await sendDueEmails();
    expect(outbox).toHaveLength(0); // Waiting a minute before the next try.
    const soon = new Date(Date.now() + 2 * 60_000);
    // Two workers at once, then a third run: still one of each.
    await Promise.all([sendDueEmails(soon), sendDueEmails(soon)]);
    await sendDueEmails(new Date(soon.getTime() + 60_000));
    expect(outbox).toHaveLength(5);
    const shipped = outbox.find((m) => m.subject.includes("has been shipped"))!;
    expect(shipped).toMatchObject({ to: mail("buyer"), fromName: "Shop a", replyTo: mail("help") });
    expect(shipped.text).toContain("Tracking number: T1");
    expect(shipped.text).toContain("Part of your order");
    expect(shipped.text).toContain((await view(o.id)).trackingToken);
    expect(outbox.find((m) => m.subject.startsWith("New order"))!.to).toBe(mail("help"));
    expect(outbox.find((m) => m.subject.startsWith("Refund for"))!.text).toContain("1,000.00");
    expect((await view(o.id)).emails.every((e: any) => e.status === "sent")).toBe(true);
  });

  it("an order that could not be written sends nothing, and a name cannot shape the message", async () => {
    const before = await db.outboxEmail.count({ where: { tenantId: A.id } });
    await expect(order("COD", { shirt: 100_000 })).rejects.toThrow();
    expect(await db.outboxEmail.count({ where: { tenantId: A.id } })).toBe(before);
    outbox = [];
    await order("COD", { shirt: 1 }, { name: "<b>Eve</b>\r\nBcc: x" });
    // A second ahead: the row is stamped by the database client's clock, which can be a tick past this one.
    await sendDueEmails(new Date(Date.now() + 1000));
    const m = outbox.find((x) => x.subject.startsWith("New order"))!;
    expect(m.html).toContain("&lt;b&gt;Eve&lt;/b&gt; Bcc: x");
  });

  it("sends everything that is due in one go, however long the list", async () => {
    const o = await order("COD", { shirt: 1 });
    await db.outboxEmail.createMany({ data: Array.from({ length: 120 }, (_, i) => ({ tenantId: A.id, orderId: o.id, kind: "order_placed", to: mail("many"), dedupeKey: `many:${o.id}:${i}` })) });
    await sendDueEmails(new Date(Date.now() + 1000));
    expect(await db.outboxEmail.count({ where: { orderId: o.id, status: { not: "SENT" } } })).toBe(0);
  });

  it("gives up after the last try, and skips addresses that cannot receive mail", async () => {
    const o = await order("COD", { shirt: 1 }, { email: "someone@example.com" });
    expect(await kinds(o.id)).toEqual(["new_order"]);
    mailFails = true;
    let at = Date.now();
    for (let i = 0; i < 7; i++) await sendDueEmails(new Date((at += 9 * 60 * 60_000 / 1.2)));
    mailFails = false;
    expect((await db.outboxEmail.findFirst({ where: { orderId: o.id } }))!.status).toBe("FAILED");
  });
});

describe("tracking and returns without an account", () => {
  it("shows the order to whoever has the link, without the address, phone or email", async () => {
    const o = await order("STRIPE", { shirt: 2 });
    const { trackingToken } = await view(o.id);
    const res = await call("get", `/track/${trackingToken}`);
    expect(res.body).toMatchObject({ orderNumber: o.orderNumber, city: "Lahore", total: 2200, shop: { name: "Shop a" } });
    expect(res.text).not.toMatch(/Mall Road|1234567|e2e-buyer/);
    expect((await call("get", `/track/${"0".repeat(64)}`)).status).toBe(404);
    expect((await call("get", `/track/nope`)).status).toBe(404);
  });

  it("a return is asked for, approved, and closed by the refund", async () => {
    const o = await order("STRIPE", { shirt: 2 });
    const { trackingToken: t, items } = await view(o.id);
    const ask = (quantity: number) => call("post", `/track/${t}/returns`, undefined, { items: [{ orderItemId: items[0].id, quantity }], reason: "Too small" });
    expect((await ask(1)).status).toBe(409); // Not sent yet.
    await A.s("post", `/orders/${o.id}/shipments`, {});
    expect((await ask(3)).status).toBe(409);
    expect(codes(await Promise.all([ask(1), ask(1)]))).toEqual([201, 409]);

    const [waiting] = (await A.s("get", "/returns?status=requested")).body.data;
    expect((await A.s("get", "/to-do")).body.returnsToAnswer).toBe(1);
    expect(waiting).toMatchObject({ orderNumber: o.orderNumber, reason: "Too small", items: [{ title: "Shirt", quantity: 1 }] });
    expect((await call("patch", `/stores/${A.id}/returns/${waiting.id}`, B.token, { decision: "approve" })).status).toBe(403);
    expect((await B.s("patch", `/returns/${waiting.id}`, { decision: "approve" })).status).toBe(404);
    expect((await A.s("patch", `/returns/${waiting.id}`, { decision: "approve", reply: "Send it to the shop" })).body.status).toBe("approved");
    expect((await A.s("patch", `/returns/${waiting.id}`, { decision: "approve" })).status).toBe(409);
    expect((await call("get", `/track/${t}`)).body.returnRequests[0]).toMatchObject({ status: "approved", reply: "Send it to the shop" });

    const v = (await A.s("post", `/orders/${o.id}/refund`, { items: [{ orderItemId: items[0].id, quantity: 1 }], restock: true, returnRequestId: waiting.id })).body;
    expect(v.returnRequests[0].status).toBe("closed");
    expect(await kinds(o.id)).toEqual(["new_order", "order_placed", "refunded", "return_approved", "return_requested", "shipped"]);
    expect((await ask(1)).status).toBe(201); // The other shirt may still come back.
  });
});

describe("draft orders", () => {
  const draft = () => ({
    name: "Bilal Ahmed",
    phone: "+92 321 7654321",
    address: { line1: "5 Canal View", city: "Lahore", country: "PK" },
    items: [{ productId: shirt, quantity: 1 }, { productId: shirt, quantity: 1 }],
    shippingAmount: 250,
    discountAmount: 100,
    note: "Ordered on WhatsApp",
    tags: ["WhatsApp"],
  });

  it("holds no stock until it is placed, then becomes one order", async () => {
    const before = await stock(shirt);
    const d = (await A.s("post", "/draft-orders", draft())).body;
    expect(d).toMatchObject({ total: 2150, items: [{ title: "Shirt", quantity: 2, lineTotal: 2000 }] });
    expect(await stock(shirt)).toBe(before);
    const placed = await Promise.all([1, 2, 3].map(() => A.s("post", `/draft-orders/${d.id}/place`, { payment: "cod" })));
    expect(codes(placed)).toEqual([201, 409, 409]);
    expect(await stock(shirt)).toBe(before - 2);
    const v = await view(placed.find((r) => r.status === 201)!.body.orderId);
    expect(v).toMatchObject({ status: "pending", total: 2150, tags: ["WhatsApp"], shippingName: "Bilal Ahmed" });
    expect(v.events.map((e: any) => e.type).sort()).toEqual(["note", "placed"]);
    expect((await A.s("put", `/draft-orders/${d.id}`, draft())).status).toBe(409);
    expect((await A.s("delete", `/draft-orders/${d.id}`)).status).toBe(409);
    expect((await A.s("get", "/draft-orders")).body.pagination.total).toBe(0);
  });

  it("refuses what cannot be delivered or sold, and stays a draft", async () => {
    const d = (await A.s("post", "/draft-orders", { ...draft(), address: null })).body;
    expect((await A.s("post", `/draft-orders/${d.id}/place`, { payment: "cod" })).status).toBe(400);
    expect((await A.s("post", `/draft-orders/${d.id}/place`, { payment: "paid_cash" })).status).toBe(201);
    const big = (await A.s("post", "/draft-orders", { ...draft(), items: [{ productId: shirt, quantity: 99_999 }] })).body;
    expect((await A.s("post", `/draft-orders/${big.id}/place`, { payment: "cod" })).status).toBe(409);
    expect((await A.s("get", `/draft-orders/${big.id}`)).body.status).toBe("open");
    expect((await A.s("delete", `/draft-orders/${big.id}`)).status).toBe(204);
    expect((await B.s("get", `/draft-orders/${d.id}`)).status).toBe(404);
  });
});

describe("customers and search", () => {
  it("one phone number is one customer, however it is typed, and never another person's account", async () => {
    const { customerService } = await import("../../src/modules/customers/customer.service");
    const find = (args: { userId?: string; phone?: string; email?: string; name?: string }) => tenantContext.run(A.id, () => db.$transaction((tx) => customerService.findOrCreate(tx as never, { tenantId: A.id, ...args })));
    const ids = await Promise.all(["0333 5556667", "+923335556667", "0092-333-5556667"].map((phone) => find({ phone, name: "Sana" })));
    expect(new Set(ids).size).toBe(1);
    const withAccount = await find({ userId: B.userId, phone: "0333 9998887" });
    expect(await find({ phone: "0333 9998887" })).not.toBe(withAccount);
  });

  it("totals are what was paid less what was refunded, and only for this shop", async () => {
    const email = mail("total");
    const c = (await A.s("post", "/customers", { name: "Total Test", email, phone: "0311 2223334", tags: ["VIP"] })).body;
    const link = async (o: { id: string }) => db.order.update({ where: { id: o.id }, data: { customerId: c.id } });
    const paid = await order("STRIPE", { shirt: 1 });
    await link(paid);
    await link(await order("COD", { shirt: 1 }));
    await A.s("post", `/orders/${paid.id}/refund`, { amount: 200 });
    const got = (await A.s("get", `/customers/${c.id}`)).body;
    expect(got).toMatchObject({ orders: 2, spent: 1000, currency: "PKR", hasAccount: false });
    expect(got.addresses).toHaveLength(1);
    expect((await A.s("get", `/orders?customerId=${c.id}`)).body.pagination.total).toBe(2);
    expect((await A.s("get", "/customers?q=3112223334")).body.data.map((x: any) => x.id)).toEqual([c.id]);
    expect((await A.s("get", "/customers?tag=VIP&sort=spent")).body.data).toHaveLength(1);
    expect((await A.s("get", "/customers?q=%25")).body.data).toHaveLength(0);
    expect((await A.s("post", "/customers", { phone: "+92 311 2223334" })).status).toBe(409);
    expect((await A.s("patch", `/customers/${c.id}`, { note: "Likes blue", phone: null })).body).toMatchObject({ note: "Likes blue", phone: null });
    expect((await A.s("patch", `/customers/${c.id}`, { name: null, email: null })).status).toBe(400);
    expect((await B.s("get", `/customers/${c.id}`)).status).toBe(404);
    expect((await call("get", `/stores/${A.id}/customers`, B.token)).status).toBe(403);
    expect((await A.s("get", "/customers/export?tag=VIP")).text).toContain("Total Test");
  });

  it("search finds orders, customers and products of this shop only", async () => {
    const o = await order("STRIPE", { shirt: 1 }, { name: "Zubaida Unique" });
    await A.s("post", `/orders/${o.id}/shipments`, { trackingNumber: "ZX-778" });
    const find = async (q: string, s = A) => (await s.s("get", `/search?q=${encodeURIComponent(q)}`)).body;
    expect((await find(`#${o.orderNumber}`)).orders[0].id).toBe(o.id);
    expect((await find("zubaida")).orders[0].id).toBe(o.id);
    expect((await find("zx-778")).orders[0].id).toBe(o.id);
    expect((await find("shir")).products[0].title).toBe("Shirt");
    expect((await find("shirt (")).products).toEqual([]);
    expect(await find("zubaida", B)).toEqual({ orders: [], customers: [], products: [] });
    expect((await call("get", `/stores/${A.id}/search?q=a`, B.token)).status).toBe(403);
  });
});
