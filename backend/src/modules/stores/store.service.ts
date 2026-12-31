import { prisma, prismaUnscoped } from "../../lib/prisma";
import { Errors } from "../../errors/AppError";
import { planService } from "../billing/plan.service";
import { FOR_SALE, Product } from "../../models/Product.model";
import { MIN_PRODUCTS, NEW_STORE_BELOW } from "./directory.service";
import { menuService } from "../site/menu.service";
import { pageService } from "../site/page.service";
import { themeService } from "../themes/theme.service";
import { shopperCardsAvailable } from "../../lib/stripe";
import type { TaxInput, UpdateBrandingInput, UpdateContactInput, UpdateCurrencyInput, UpdateDomainInput, UpdateTrendSharingInput } from "./store.validation";

const toPublicProfile = (t: {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  themeColor: string | null;
  currency: string;
  description: string | null;
}) => ({
  id: t.id,
  name: t.name,
  slug: t.slug,
  logoUrl: t.logoUrl,
  themeColor: t.themeColor,
  currency: t.currency,
  // Issue 2: the shop's own one-liner. Public because the storefront shows it; whether the shop is
  // listed in the directory is NOT here, because that is the owner's setting and no shopper's business.
  description: t.description,
});

export const storeService = {
  /** By id, or by the short name in the shop's address. An id always wins, so no shop can take another's by its name. */
  async getPublicProfile(idOrSlug: string) {
    const tenant = (await prisma.tenant.findUnique({ where: { id: idOrSlug } })) ?? (await prisma.tenant.findUnique({ where: { slug: idOrSlug.toLowerCase() } }));
    if (!tenant) throw Errors.notFound("Store");
    // Store Themes: the published theme only (never the owner's draft), or null for the default look.
    const [theme, menu, pages] = await Promise.all([themeService.publishedFor(tenant.id), menuService.shown(tenant.id, tenant.menu), pageService.links(tenant.id)]);
    return {
      ...toPublicProfile(tenant),
      theme,
      menu,
      pages,
      // The same rule as checkout's payment options. The storefront footer says "Secure checkout by
      // Stripe" only then.
      cardPayments: shopperCardsAvailable(),
      open: tenant.isOpen,
    };
  },

  /**
   * The owner's choice about the platform's shared trends. On (the default), this shop's paid orders
   * count toward the anonymous totals of Product Scout and Trend Scout; off, they are left out from
   * the next daily run. Either way the shop can still see the trends.
   */
  async trendSharing(storeId: string) {
    const tenant = await prisma.tenant.findUnique({ where: { id: storeId }, select: { shareSalesInTrends: true } });
    if (!tenant) throw Errors.notFound("Store");
    return { shareSalesInTrends: tenant.shareSalesInTrends };
  },

  async setTrendSharing(storeId: string, input: UpdateTrendSharingInput) {
    const tenant = await prisma.tenant.update({ where: { id: storeId }, data: { shareSalesInTrends: input.shareSalesInTrends }, select: { shareSalesInTrends: true } });
    return { shareSalesInTrends: tenant.shareSalesInTrends };
  },

  async tax(storeId: string) {
    const tenant = await prisma.tenant.findUnique({ where: { id: storeId }, select: { taxRate: true, pricesIncludeTax: true } });
    if (!tenant) throw Errors.notFound("Store");
    return { taxRate: Number(tenant.taxRate.toString()), pricesIncludeTax: tenant.pricesIncludeTax };
  },

  /** From the next order on; every order keeps the tax it was sold with. */
  async setTax(storeId: string, input: TaxInput) {
    await prisma.tenant.update({ where: { id: storeId }, data: { taxRate: input.taxRate.toFixed(2), pricesIncludeTax: input.pricesIncludeTax } });
    return this.tax(storeId);
  },

  async contact(storeId: string) {
    const tenant = await prisma.tenant.findUnique({ where: { id: storeId }, select: { contactEmail: true, contactPhone: true } });
    if (!tenant) throw Errors.notFound("Store");
    return tenant;
  },

  async updateContact(storeId: string, input: UpdateContactInput) {
    return prisma.tenant.update({ where: { id: storeId }, data: input, select: { contactEmail: true, contactPhone: true } });
  },

  async updateBranding(storeId: string, input: UpdateBrandingInput) {
    const tenant = await prisma.tenant.update({ where: { id: storeId }, data: input });
    // The owner is editing, so they see their directory setting back; a shopper reading
    // getPublicProfile does not.
    return { ...toPublicProfile(tenant), listedInDirectory: tenant.listedInDirectory };
  },

  /**
   * Whether this shop appears in the public directory right now, and if not, why. The owner should
   * not have to guess: a shop can be switched on and still be held back for having too few
   * products (directory.service.ts), and that is worth saying out loud rather than failing quietly.
   */
  async directoryListing(storeId: string) {
    const tenant = await prisma.tenant.findFirst({
      where: { id: storeId },
      select: { listedInDirectory: true, description: true, isOpen: true },
    });
    if (!tenant) throw Errors.notFound("Store");

    const products = await Product.countDocuments({ storeId, ...FOR_SALE });
    const listed = tenant.isOpen && tenant.listedInDirectory && products >= MIN_PRODUCTS;
    let reason: string | null = null;
    if (!tenant.listedInDirectory) reason = "Your shop is not listed because you have turned the directory listing off.";
    else if (!tenant.isOpen) reason = "Your shop is closed. It appears in the shop list once you open it.";
    else if (products < MIN_PRODUCTS)
      reason = `Add at least ${MIN_PRODUCTS} ${MIN_PRODUCTS === 1 ? "product" : "products"} to appear in the shop list.`;

    return { listedInDirectory: tenant.listedInDirectory, description: tenant.description, listed, productCount: products, minimumProducts: MIN_PRODUCTS, newStoreBelow: NEW_STORE_BELOW, reason };
  },

  /**
   * Whether the store's currency can still be changed, and why not. It is locked once the store has
   * sold anything (online or at the register) or a shopper is part-way through paying: orders,
   * refunds and reports are recorded in the currency they were taken in, and prices are stored as
   * plain numbers, so switching later would turn a $12 product into Rs 12 without anyone noticing.
   */
  async currencyLock(storeId: string): Promise<{ locked: boolean; reason: string | null }> {
    const [order, pending] = await Promise.all([
      prismaUnscoped.order.findFirst({ where: { tenantId: storeId }, select: { id: true } }),
      prismaUnscoped.checkoutSession.findFirst({ where: { tenantId: storeId, status: "PENDING", expiresAt: { gt: new Date() } }, select: { id: true } }),
    ]);
    if (order) return { locked: true, reason: "The currency cannot be changed after the shop's first sale, because past orders and reports are in the current currency." };
    if (pending) return { locked: true, reason: "A shopper is paying for an order right now; try again in half an hour." };
    return { locked: false, reason: null };
  },

  async updateCurrency(storeId: string, input: UpdateCurrencyInput) {
    const current = await prisma.tenant.findUnique({ where: { id: storeId }, select: { currency: true } });
    if (!current) throw Errors.notFound("Store");
    if (current.currency !== input.currency) {
      const lock = await this.currencyLock(storeId);
      if (lock.locked) throw Errors.conflict(lock.reason!);
    }
    const tenant = await prisma.tenant.update({ where: { id: storeId }, data: { currency: input.currency } });
    return { ...toPublicProfile(tenant), currencyLocked: (await this.currencyLock(storeId)).locked };
  },

  /**
   * Sets or clears the store's custom domain. Setting one needs a plan that includes it (none does yet);
   * clearing one is always allowed, so a store that lapses to Free can still remove its domain.
   * Only the name is stored: serving the storefront on that domain is not built yet.
   */
  async updateDomain(storeId: string, input: UpdateDomainInput) {
    if (input.customDomain !== null) await planService.assertCustomDomainAllowed(storeId);
    try {
      const tenant = await prisma.tenant.update({ where: { id: storeId }, data: { customDomain: input.customDomain } });
      return { customDomain: tenant.customDomain };
    } catch (err) {
      if ((err as { code?: string }).code === "P2002") throw Errors.conflict("That domain is already used by another shop");
      throw err;
    }
  },
};
