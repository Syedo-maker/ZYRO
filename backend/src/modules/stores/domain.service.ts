import crypto from "node:crypto";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { domainHost, type DnsRecord, type DomainHost } from "../../lib/domainHost";
import { errorMessage, logger } from "../../lib/logger";
import { PLANS } from "../../lib/plans";
import { prismaUnscoped } from "../../lib/prisma";
import { liveDomain, SHOP_URL_FIELDS, siteUrl } from "../../lib/shopUrl";
import { planService } from "../billing/plan.service";
import { tellOwner } from "./owner.email";

/** A domain may be unreachable for this long before the shop goes back to its ZYRO address. */
const PATIENCE_MS = 24 * 60 * 60 * 1000;

/**
 * Proves that whoever runs this shop also runs the domain. Without it, a domain that points here could be
 * claimed by any shop, and its customers sent to a stranger.
 */
export const proof = (storeId: string, domain: string) =>
  `zyro-${crypto.createHmac("sha256", `zyro-domain:${env.jwt.accessSecret}`).update(`${storeId}:${domain}`).digest("hex").slice(0, 32)}`;

const reserved = () => ["vercel.app", "onrender.com", ...[env.storefrontUrl, env.publicUrl, ...env.corsOrigins].map((u) => new URL(u).hostname)];

/** The name as a domain company's page asks for it: "@" for the domain itself, "www" for www.example.com. */
const shortName = (name: string, apex: string) => (name === apex ? "@" : name.endsWith(`.${apex}`) ? name.slice(0, -apex.length - 1) : name);

const select = { id: true, name: true, domainFailingAt: true, owner: { select: { email: true } }, ...SHOP_URL_FIELDS } as const;
const shopOf = (id: string) => prismaUnscoped.tenant.findUniqueOrThrow({ where: { id }, select });
type Shop = Awaited<ReturnType<typeof shopOf>>;

/** Looks at the domain now, and remembers it when it works. */
async function look(shop: Shop, host: DomainHost): Promise<{ ready: boolean; records: DnsRecord[] }> {
  const domain = shop.customDomain!;
  const name = `_zyro.${domain}`;
  const value = proof(shop.id, domain);
  const [state, texts] = await Promise.all([host.state(domain), host.txt(name)]);
  const proven = texts.includes(value);
  const ready = state.ready && proven;
  if (ready) await prismaUnscoped.tenant.updateMany({ where: { id: shop.id, customDomain: domain, domainReadyAt: null }, data: { domainReadyAt: new Date(), domainFailingAt: null } });
  const short = (r: DnsRecord) => ({ ...r, name: shortName(r.name, state.apex) });
  return { ready, records: [...state.records, { type: "TXT" as const, name, value, found: proven }].map(short) };
}

export const domainService = {
  /** The shop's own domain, and what is left to do for it. One that is not working yet is looked at now. */
  async view(storeId: string) {
    const shop = await shopOf(storeId);
    const host = domainHost();
    const included = PLANS[(await planService.getTenantPlan(storeId)).tier].customDomain;
    const old = await prismaUnscoped.oldShopAddress.findMany({ where: { tenantId: storeId }, orderBy: { createdAt: "desc" }, select: { slug: true } });
    const base = { available: host !== null, included, oldAddresses: old.map((o) => o.slug) };
    if (!shop.customDomain) return { ...base, domain: null };
    if (shop.domainReadyAt || !host) return { ...base, domain: { name: shop.customDomain, ready: shop.domainReadyAt !== null, records: [] } };
    return { ...base, domain: { name: shop.customDomain, ...(await look(shop, host)) } };
  },

  async set(storeId: string, wanted: string | null) {
    const shop = await shopOf(storeId);
    const host = domainHost();
    // www.example.com and example.com are one shop; people reach it at either.
    const domain = wanted?.replace(/^www\.(?=.+\.)/, "") ?? null;
    if (domain !== null) {
      await planService.assertCustomDomainAllowed(storeId);
      if (!host) throw Errors.conflict("Shops cannot use their own domain name yet.");
      if (reserved().some((r) => domain === r || domain.endsWith(`.${r}`))) throw Errors.validation("Enter a domain that is yours.");
      if (domain === shop.customDomain) return this.view(storeId);
      const other = await prismaUnscoped.tenant.findUnique({ where: { customDomain: domain }, select: { id: true, domainReadyAt: true } });
      if (other?.domainReadyAt) throw Errors.conflict("Another shop uses this domain.");
      await host.add(domain);
      // Somebody typed it before and never proved it was theirs.
      if (other) await prismaUnscoped.tenant.updateMany({ where: { id: other.id, customDomain: domain, domainReadyAt: null }, data: { customDomain: null } });
    }
    try {
      await prismaUnscoped.tenant.update({ where: { id: storeId }, data: { customDomain: domain, domainReadyAt: null, domainFailingAt: null } });
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw Errors.conflict("Another shop uses this domain.");
      throw err;
    }
    if (shop.customDomain && shop.customDomain !== domain) await this.release(shop.customDomain);
    return this.view(storeId);
  },

  /** The web host stops answering for a domain. A failure is only untidy, so it is logged. */
  async release(domain: string): Promise<void> {
    await domainHost()?.remove(domain).catch((err) => logger.warn({ err: errorMessage(err), domain }, "the web host still answers for a domain no shop uses"));
  },

  /** Which shop a domain opens, for the web app when it is opened on one. `live` is false when the shop is back at its ZYRO address. */
  async shopAt(domain: string) {
    const name = domain.toLowerCase().replace(/^www\./, "");
    const shop = await prismaUnscoped.tenant.findUnique({ where: { customDomain: name }, select: { id: true, ...SHOP_URL_FIELDS } });
    if (!shop?.domainReadyAt) return null;
    return { id: shop.id, slug: shop.slug, live: liveDomain(shop) !== null, site: siteUrl() };
  },

  /** Every domain again: one that started working, and one that stopped. */
  async sweep(now = new Date()): Promise<void> {
    const host = domainHost();
    if (!host) return;
    const shops = await prismaUnscoped.tenant.findMany({ where: { customDomain: { not: null } }, select });
    for (const shop of shops) {
      const settings = { button: "Open settings", url: `${siteUrl()}/admin/settings` };
      try {
        const { ready } = shop.domainReadyAt ? await host.state(shop.customDomain!) : await look(shop, host);
        if (!shop.domainReadyAt) {
          if (ready) await tellOwner(shop.owner.email, `${shop.customDomain} opens your shop`, `${shop.name} is now at ${shop.customDomain}. Links to its ZYRO address go there too.`, { button: "Open your shop", url: `https://${shop.customDomain}` });
        } else if (ready) {
          if (shop.domainFailingAt) await prismaUnscoped.tenant.update({ where: { id: shop.id }, data: { domainFailingAt: null } });
        } else if (!shop.domainFailingAt) {
          await prismaUnscoped.tenant.update({ where: { id: shop.id }, data: { domainFailingAt: now } });
        } else if (now.getTime() - shop.domainFailingAt.getTime() >= PATIENCE_MS) {
          await prismaUnscoped.tenant.update({ where: { id: shop.id }, data: { domainReadyAt: null, domainFailingAt: null } });
          await tellOwner(shop.owner.email, `${shop.customDomain} stopped working`, `${shop.customDomain} no longer reaches your shop, so customers find it at its ZYRO address again. Check the domain's records where you bought it.`, settings);
        }
      } catch (err) {
        logger.warn({ err: errorMessage(err), tenantId: shop.id }, "could not check a shop's domain; the next run does it");
      }
    }
  },
};
