/**
 * Where a shop is found: its address at ZYRO, which can change without breaking links, and its own domain,
 * which works only once its owner proved it is theirs (launch plan, phase 8).
 */
process.env.RATE_LIMIT_ENABLED = "false";
process.env.APP_ENV = "test";

import request from "supertest";
import type { Express } from "express";
import type { DomainHost } from "../../src/lib/domainHost";

let app: Express;
let db: typeof import("../../src/lib/prisma").prismaUnscoped;
let domains: typeof import("../../src/modules/stores/domain.service");
const suffix = Date.now().toString(36);
const sent: { to: string; subject: string; text: string }[] = [];
const userIds: string[] = [];

/** A web host and the world's DNS. */
const served = new Set<string>();
const reaches = new Set<string>();
const texts = new Map<string, string>();
const host: DomainHost = {
  add: async (d) => void served.add(d),
  remove: async (d) => void served.delete(d),
  state: async (d) => ({ ready: served.has(d) && reaches.has(d), apex: d.split(".").slice(-2).join("."), records: [{ type: "CNAME", name: d, value: "target.example", found: reaches.has(d) }] }),
  txt: async (name) => (texts.has(name) ? [texts.get(name)!] : []),
};
const setHost = async (h: DomainHost | undefined) => (await import("../../src/lib/domainHost")).setDomainHost(h);

type Method = "get" | "post" | "put" | "patch" | "delete";
const call = (token: string | null, method: Method, path: string, body?: object) => {
  let r = request(app)[method](`/api/v1${path}`);
  if (token) r = r.set("Authorization", `Bearer ${token}`);
  return body ? r.send(body) : r;
};
async function shop(tag: string, plan: "FREE" | "PRO" = "PRO") {
  const email = `verify-address-${tag}-${suffix}@example.com`;
  const slug = `verify-address-${tag}-${suffix}`;
  const reg = await call(null, "post", "/auth/register", { email, password: "password123", storeName: `Address ${tag}`, storeSlug: slug });
  userIds.push(reg.body.user.id);
  const token = reg.body.accessToken as string;
  const id = (await call(token, "get", "/users/me/stores")).body[0].id as string;
  if (plan === "PRO") await db.tenant.update({ where: { id }, data: { plan, planExpiresAt: new Date(Date.now() + 30 * 86_400_000) } });
  return { id, token, email, slug };
}
type Shop = Awaited<ReturnType<typeof shop>>;
const setDomain = (s: Shop, customDomain: string | null) => call(s.token, "patch", `/stores/${s.id}/domain`, { customDomain });
/** Adds the records the shop was told to add. */
async function addRecords(s: Shop, domain: string) {
  const { records } = (await call(s.token, "get", `/stores/${s.id}/domain`)).body.domain;
  texts.set(`_zyro.${domain}`, records.find((r: { type: string }) => r.type === "TXT").value);
  reaches.add(domain);
}

beforeAll(async () => {
  ({ app } = await import("../../src/app"));
  ({ prismaUnscoped: db } = await import("../../src/lib/prisma"));
  domains = await import("../../src/modules/stores/domain.service");
  (await import("../../src/lib/email")).setEmailGateway({ send: async (m) => void sent.push(m) });
  await setHost(host);
  await (await import("../../src/lib/mongo")).connectMongo();
}, 60_000);

afterAll(async () => {
  await db.tenant.deleteMany({ where: { ownerId: { in: userIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await (await import("../../src/lib/redis")).closeRedis();
  await (await import("mongoose")).default.disconnect();
  await db.$disconnect();
});

describe("a new address", () => {
  it("opens the shop, and so does the one it had before", async () => {
    const s = await shop("move");
    const next = `verify-moved-${suffix}`;
    expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug: next })).body).toEqual({ slug: next });
    for (const at of [next, s.slug, s.slug.toUpperCase(), s.id]) expect((await call(null, "get", `/stores/${at}`)).body).toMatchObject({ id: s.id, slug: next });
    expect((await call(null, "get", `/stores/by-slug/${s.slug}`)).body.id).toBe(s.id);
    // A link shared before still shows the shop, and names its address of today.
    const card = await call(null, "get", `/seo/preview?path=/store/${s.slug}`);
    expect(card.text).toContain(`/store/${next}"`);
    expect(card.text).not.toContain(s.slug);
  });

  it("nobody else can take the old one, and its shop can have it back", async () => {
    const [s, other] = [await shop("keep"), await shop("thief")];
    await call(s.token, "put", `/stores/${s.id}/address`, { slug: `verify-kept-${suffix}` });
    expect((await call(null, "get", `/stores/slug-availability?slug=${s.slug}`)).body).toMatchObject({ available: false, reason: "taken" });
    expect((await call(other.token, "put", `/stores/${other.id}/address`, { slug: s.slug })).status).toBe(409);
    expect((await call(null, "post", "/auth/register", { email: `verify-address-new-${suffix}@example.com`, password: "password123", storeName: "New", storeSlug: s.slug })).status).toBe(409);
    expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug: s.slug })).status).toBe(200);
    expect((await call(null, "get", `/stores/verify-kept-${suffix}`)).body.slug).toBe(s.slug);
  });

  it("keeps five earlier ones at most, and refuses a bad or a taken one", async () => {
    const s = await shop("many");
    for (let i = 1; i <= 5; i++) expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug: `verify-many-${i}-${suffix}` })).status).toBe(200);
    expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug: `verify-many-6-${suffix}` })).status).toBe(409);
    expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug: `verify-many-1-${suffix}` })).status).toBe(200);
    for (const slug of ["No Spaces", "ab", "demo-scout-x"]) expect((await call(s.token, "put", `/stores/${s.id}/address`, { slug })).status).toBe(400);
  });

  it("is the owner's alone to change", async () => {
    const [s, other] = [await shop("mine"), await shop("notmine")];
    expect((await call(other.token, "put", `/stores/${s.id}/address`, { slug: `verify-stolen-${suffix}` })).status).toBe(403);
    expect((await call(other.token, "get", `/stores/${s.id}/domain`)).status).toBe(403);
    expect((await call(null, "patch", `/stores/${s.id}/domain`, { customDomain: null })).status).toBe(401);
  });
});

describe("the shop's own domain", () => {
  it("opens the shop once its records are there, and every link to the shop goes to it", async () => {
    const s = await shop("own");
    const domain = `own-${suffix}.example.com`;
    const set = await setDomain(s, `www.${domain}`);
    expect(set.body).toMatchObject({ available: true, included: true, domain: { name: domain, ready: false } });
    // The names are written as a domain company's page asks for them.
    expect(set.body.domain.records.map((r: { type: string; name: string }) => [r.type, r.name])).toEqual([["CNAME", `own-${suffix}`], ["TXT", `_zyro.own-${suffix}`]]);
    expect((await call(null, "get", `/stores/by-domain/${domain}`)).status).toBe(404);
    expect((await call(null, "get", `/stores/${s.slug}`)).body.domain).toBeNull();

    await addRecords(s, domain);
    expect((await call(s.token, "get", `/stores/${s.id}/domain`)).body.domain).toMatchObject({ name: domain, ready: true });
    expect((await call(null, "get", `/stores/by-domain/www.${domain}`)).body).toMatchObject({ id: s.id, slug: s.slug, live: true });
    expect((await call(null, "get", `/stores/${s.slug}`)).body.domain).toBe(domain);
    const { shopUrl } = await import("../../src/lib/shopUrl");
    expect(shopUrl(await db.tenant.findUniqueOrThrow({ where: { id: s.id } }), "/cart")).toBe(`https://${domain}/cart`);
    // Search engines and shared links, asked on the shop's own site.
    expect((await call(null, "get", `/seo/sitemap.xml?host=${domain}`)).text).toContain(`<loc>https://${domain}/products</loc>`);
    const card = (await call(null, "get", `/seo/preview?host=${domain}&path=/`)).text;
    expect(card).toContain(`content="https://${domain}"`);
    expect(card).toContain('property="og:site_name" content="Address own"');
    expect((await call(null, "get", `/seo/preview?host=nobody.example.com&path=/`)).text).toContain('property="og:site_name" content="ZYRO"');
  });

  it("is not given to a shop that cannot prove it, even when the domain points here", async () => {
    const [s, thief] = [await shop("real"), await shop("fake")];
    const domain = `real-${suffix}.example.com`;
    await setDomain(s, domain);
    await addRecords(s, domain);
    // Another shop types the same name before the owner looks: it gets the claim, but not the domain.
    await setDomain(thief, domain);
    expect((await call(thief.token, "get", `/stores/${thief.id}/domain`)).body.domain.ready).toBe(false);
    expect((await call(null, "get", `/stores/by-domain/${domain}`)).status).toBe(404);
    expect((await setDomain(s, domain)).body.domain.ready).toBe(true);
    // Proven: nobody else can even ask for it.
    expect((await setDomain(thief, domain)).status).toBe(409);
  });

  it("needs a plan that includes it, and never ZYRO's own names", async () => {
    const free = await shop("free", "FREE");
    expect((await call(free.token, "get", `/stores/${free.id}/domain`)).body).toEqual({ available: true, included: false, oldAddresses: [], domain: null });
    const refused = await setDomain(free, "shop.example.com");
    expect([refused.status, refused.body.upgrade.requiredPlan]).toEqual([402, "Pro"]);
    const s = await shop("names");
    for (const name of ["zyro.vercel.app", "localhost.com/x", "https://shop.example.com"]) expect((await setDomain(s, name)).status).toBe(400);
  });

  it("sends people back to the ZYRO address when the plan ends, and forgets nothing", async () => {
    const s = await shop("lapse");
    const domain = `lapse-${suffix}.example.com`;
    await setDomain(s, domain);
    await addRecords(s, domain);
    await call(s.token, "get", `/stores/${s.id}/domain`);
    await db.tenant.update({ where: { id: s.id }, data: { planExpiresAt: new Date(Date.now() - 10 * 86_400_000) } });
    expect((await call(null, "get", `/stores/by-domain/${domain}`)).body).toMatchObject({ slug: s.slug, live: false });
    expect((await call(null, "get", `/stores/${s.id}`)).body.domain).toBeNull();
    // Removing it is always allowed, and the web host stops answering for it.
    expect((await setDomain(s, null)).body.domain).toBeNull();
    expect(served.has(domain)).toBe(false);
  });

  it("tells the owner when it starts working, and when it stopped for a day", async () => {
    const s = await shop("watch");
    const domain = `watch-${suffix}.example.com`;
    const about = () => sent.filter((m) => m.to === s.email && m.subject.startsWith(domain)).map((m) => m.subject);
    await setDomain(s, domain);
    await domains.domainService.sweep();
    expect(about()).toEqual([]);
    await addRecords(s, domain).then(() => db.tenant.update({ where: { id: s.id }, data: { domainReadyAt: null } }));
    await domains.domainService.sweep();
    expect(about()).toEqual([`${domain} opens your shop`]);

    reaches.delete(domain);
    await domains.domainService.sweep();
    expect((await call(null, "get", `/stores/by-domain/${domain}`)).status).toBe(200); // a moment's trouble changes nothing
    await domains.domainService.sweep(new Date(Date.now() + 25 * 3_600_000));
    expect((await call(null, "get", `/stores/by-domain/${domain}`)).status).toBe(404);
    expect(about()).toEqual([`${domain} opens your shop`, `${domain} stopped working`]);
  });

  it("is on the price list only where the platform can serve one", async () => {
    const pro = async () => (await call(null, "get", "/plans")).body.plans.map((p: { customDomain: boolean }) => p.customDomain);
    expect(await pro()).toEqual([false, true, true]);
    await setHost(undefined);
    expect(await pro()).toEqual([false, false, false]);
    await setHost(host);
  });
});

describe("the web host's answers", () => {
  const real = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = real;
  });
  it("become the records to add, for a domain and for a name under one", async () => {
    const { env } = await import("../../src/config/env");
    Object.assign(env.domains, { token: "test-token", project: "prj_1", team: "" });
    await setHost(undefined);
    const asked: string[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const { pathname } = new URL(url);
      asked.push(`${init.method} ${pathname}`);
      const name = pathname.split("/")[5] ?? "";
      if (pathname.endsWith("/config")) return Response.json({ misconfigured: true, recommendedIPv4: [{ rank: 2, value: ["1.1.1.1"] }, { rank: 1, value: ["76.76.21.21"] }], recommendedCNAME: [{ rank: 1, value: "abc.vercel-dns.com." }] });
      if (init.method === "POST" && pathname.endsWith("/domains")) return Response.json({}, { status: 409 });
      return Response.json({ name, apexName: "shop.pk", verified: false, verification: [{ type: "TXT", domain: "_vercel.shop.pk", value: "vc-1" }] });
    }) as typeof fetch;
    try {
      const vercel = (await import("../../src/lib/domainHost")).domainHost()!;
      await vercel.add("shop.pk"); // here already: fine
      expect(asked).toContain("POST /v10/projects/prj_1/domains");
      expect((await vercel.state("shop.pk")).records.map((r) => [r.type, r.name, r.value])).toEqual([["A", "shop.pk", "76.76.21.21"], ["CNAME", "www.shop.pk", "abc.vercel-dns.com"], ["TXT", "_vercel.shop.pk", "vc-1"]]);
      expect((await vercel.state("mall.shop.pk")).records[0]).toMatchObject({ type: "CNAME", name: "mall.shop.pk", value: "abc.vercel-dns.com", found: false });
      globalThis.fetch = (async () => new Response("{}", { status: 401 })) as unknown as typeof fetch;
      await expect(vercel.state("shop.pk")).rejects.toMatchObject({ status: 503 });
    } finally {
      Object.assign(env.domains, { token: "", project: "" });
      await setHost(host);
    }
  });
});
