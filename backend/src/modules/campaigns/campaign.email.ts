import { env } from "../../config/env";
import type { EmailMessage } from "../../lib/email";
import { emailHtml, type EmailBlock } from "../../lib/emailLayout";
import { offerText, type Offer } from "../discounts/discount.text";

export interface CampaignShop {
  name: string;
  slug: string;
  currency: string;
  contactEmail: string | null;
}

/** The email as customers get it. Without `links` (a preview or a test) the unsubscribe link goes nowhere. */
export function renderCampaign(
  campaign: { subject: string; body: string },
  shop: CampaignShop,
  discount: (Offer & { code: string }) | null,
  links?: { page: string; oneClick: string }
): Omit<EmailMessage, "to"> & { html: string } {
  const paragraphs = campaign.body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const url = `${env.storefrontUrl.replace(/\/+$/, "")}/store/${shop.slug}`;
  const offer = discount && offerText(discount, shop.currency);
  const blocks: EmailBlock[] = [
    ...paragraphs.map((p) => ({ p })),
    ...(discount ? [{ lines: [{ label: offer!, value: discount.code }] }, { p: "Type the code at checkout." }] : []),
    { button: "Shop now", url },
  ];
  const why = `You get this because you agreed to offers from ${shop.name}.`;
  const stop = links?.page ?? url;
  return {
    subject: campaign.subject,
    text: [...paragraphs, ...(discount ? [`${offer} with the code ${discount.code}.`] : []), `Shop now: ${url}`, `--\n${why} To stop them: ${stop}`].join("\n\n"),
    html: emailHtml({ from: shop.name, heading: campaign.subject, blocks, footer: why, footerLink: { text: "Unsubscribe", url: stop } }),
    fromName: shop.name,
    replyTo: shop.contactEmail ?? undefined,
    ...(links ? { headers: { "List-Unsubscribe": `<${links.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  };
}
