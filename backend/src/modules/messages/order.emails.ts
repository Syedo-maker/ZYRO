import type { OutboxEmail } from "@prisma/client";
import { env } from "../../config/env";
import { formatPrice } from "../../lib/currencies";
import type { EmailMessage } from "../../lib/email";
import { prismaUnscoped } from "../../lib/prisma";
import type { EmailKind } from "./outbox.service";

/**
 * What each order email says. Built from the order when it is sent, as blocks that become both the plain
 * text and the simple HTML version, so the two can never disagree. Everything a person typed is one line,
 * cut short and escaped.
 */

type Block =
  | { p: string }
  | { lines: { label: string; value: string }[] }
  | { button: string; url: string };

const site = () => env.storefrontUrl.replace(/\/+$/, "");
export const trackingUrl = (token: string) => `${site()}/track/${token}`;
const clean = (value: string | null | undefined, max = 120) => (value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function toText(blocks: Block[], footer: string): string {
  const part = (b: Block) => ("p" in b ? b.p : "button" in b ? `${b.button}: ${b.url}` : b.lines.map((l) => (l.value ? `${l.label}: ${l.value}` : l.label)).join("\n"));
  return [...blocks.map(part), footer].join("\n\n");
}

function toHtml(heading: string, blocks: Block[], footer: string): string {
  const part = (b: Block) => {
    if ("p" in b) return `<p style="margin:0 0 16px">${escape(b.p)}</p>`;
    if ("button" in b) return `<p style="margin:24px 0"><a href="${escape(b.url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${escape(b.button)}</a></p>`;
    return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 16px">${b.lines
      .map((l) => `<tr><td style="padding:6px 12px 6px 0">${escape(l.label)}</td><td style="padding:6px 0;text-align:right;white-space:nowrap">${escape(l.value)}</td></tr>`)
      .join("")}</table>`;
  };
  return `<!doctype html><html lang="en"><body style="margin:0;background:#fff;color:#111;font:16px/1.5 -apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:0 auto;padding:32px 20px"><h1 style="font-size:22px;line-height:1.3;margin:0 0 20px">${escape(heading)}</h1>${blocks.map(part).join("")}<p style="margin:32px 0 0;color:#555;font-size:14px">${escape(footer)}</p></div></body></html>`;
}

/** The message, or null when there is nothing left to say (the order or shipment is gone). */
export async function renderOrderEmail(row: Pick<OutboxEmail, "orderId" | "kind" | "data">): Promise<Omit<EmailMessage, "to"> | null> {
  const order = await prismaUnscoped.order.findUnique({
    where: { id: row.orderId },
    include: {
      items: true,
      payments: true,
      shipments: { include: { items: true } },
      returnRequests: { orderBy: { createdAt: "desc" } },
      tenant: { select: { name: true, contactEmail: true, contactPhone: true, paymentSettings: true } },
    },
  });
  if (!order) return null;

  const data = (row.data ?? {}) as { shipmentId?: string; amount?: number; returnRequestId?: string; partial?: boolean };
  const kind = row.kind as EmailKind;
  const shop = clean(order.tenant.name, 60);
  const number = `#${order.orderNumber}`;
  const money = (n: { toString(): string } | number) => formatPrice(Number(n.toString()), order.currency);
  const method = order.payments[0]?.method;
  const track: Block = { button: "Track your order", url: trackingUrl(order.trackingToken) };
  const manage: Block = { button: "Open the order", url: `${site()}/admin/orders/${order.id}` };
  const itemLines = order.items.map((i) => ({ label: `${i.quantity} × ${clean(i.productTitleSnapshot)}`, value: money(i.lineTotal) }));
  const totals = [
    ...(Number(order.discountAmount) > 0 ? [{ label: "Discount", value: `-${money(order.discountAmount)}` }] : []),
    ...(Number(order.shippingAmount) > 0 ? [{ label: "Shipping", value: money(order.shippingAmount) }] : []),
    ...(Number(order.taxAmount) > 0 ? [{ label: "Tax", value: money(order.taxAmount) }] : []),
    { label: "Total", value: money(order.total) },
  ];
  const shipment = order.shipments.find((s) => s.id === data.shipmentId);
  const request = order.returnRequests.find((r) => r.id === data.returnRequestId);
  const unitTitle = (id: string) => clean(order.items.find((i) => i.id === id)?.productTitleSnapshot);
  const units = (rows: { orderItemId: string; quantity: number }[]): Block => ({ lines: rows.map((i) => ({ label: `${i.quantity} × ${unitTitle(i.orderItemId)}`, value: "" })) });

  let heading: string;
  let subject: string;
  let blocks: Block[];
  switch (kind) {
    case "order_placed": {
      const bank = order.tenant.paymentSettings;
      heading = "Thank you for your order";
      subject = `Order ${number} received`;
      blocks = [
        { p: `${shop} has your order ${number}.` },
        { lines: [...itemLines, ...totals] },
        ...(method === "COD" ? [{ p: `Pay ${money(order.total)} in cash when it arrives.` }] : []),
        ...(method === "BANK_TRANSFER" && bank
          ? [
              { p: `Send ${money(order.total)} to this account, then upload the receipt from the tracking page.` },
              {
                lines: [
                  { label: "Bank", value: clean(bank.bankName) },
                  { label: "Account name", value: clean(bank.bankAccountName) },
                  { label: "Account number", value: clean(bank.bankAccountNumber) },
                ].filter((l) => l.value),
              },
            ]
          : []),
        track,
      ];
      break;
    }
    case "payment_received":
      heading = "Payment received";
      subject = `Payment received for order ${number}`;
      blocks = [{ p: `${shop} has received ${money(order.total)} for your order ${number} and will send it next.` }, track];
      break;
    case "shipped":
      if (!shipment) return null;
      heading = "Your order is on its way";
      subject = `Order ${number} has been shipped`;
      blocks = [
        { p: data.partial ? `Part of your order ${number} has left. The rest follows separately.` : `Your order ${number} has left ${shop}.` },
        units(shipment.items),
        ...(shipment.carrier || shipment.trackingNumber
          ? [{ lines: [{ label: "Courier", value: clean(shipment.carrier) }, { label: "Tracking number", value: clean(shipment.trackingNumber) }].filter((l) => l.value) }]
          : []),
        ...(order.status === "PENDING" && method === "COD" ? [{ p: `Keep ${money(order.total)} ready for the courier.` }] : []),
        track,
      ];
      break;
    case "delivered":
      heading = "Your order has been delivered";
      subject = `Order ${number} has been delivered`;
      blocks = [{ p: `The courier delivered your order ${number} from ${shop}. If something is wrong with it, ask for a return from the tracking page.` }, track];
      break;
    case "refunded":
      heading = "You have been refunded";
      subject = `Refund for order ${number}`;
      blocks = [
        { p: `${shop} has refunded ${money(data.amount ?? 0)} for your order ${number}.` },
        ...(method === "STRIPE" ? [{ p: "It can take 5 to 10 days to reach your card." }] : []),
        track,
      ];
      break;
    case "cancelled":
      heading = "Your order was cancelled";
      subject = `Order ${number} was cancelled`;
      blocks = [
        { p: `${shop} has cancelled your order ${number}.` },
        { p: data.amount ? `${money(data.amount)} is being returned to you.` : "You have not been charged." },
        track,
      ];
      break;
    case "return_approved":
    case "return_declined": {
      if (!request) return null;
      const yes = kind === "return_approved";
      heading = yes ? "Your return was approved" : "Your return was declined";
      subject = `Return for order ${number} ${yes ? "approved" : "declined"}`;
      blocks = [units(request.items as unknown as { orderItemId: string; quantity: number }[]), ...(request.reply ? [{ p: `${shop}: ${clean(request.reply, 1000)}` }] : []), track];
      break;
    }
    case "new_order":
      heading = `New order ${number}`;
      subject = `New order ${number}, ${money(order.total)}`;
      blocks = [
        { lines: [...itemLines, ...totals] },
        { lines: [{ label: "Customer", value: clean(order.shippingName) || "Guest" }, { label: "City", value: clean((order.shippingAddress as { city?: string } | null)?.city) }].filter((l) => l.value) },
        { p: method === "COD" ? "Cash on delivery." : method === "BANK_TRANSFER" ? "Bank transfer. Wait for the receipt before you ship." : "Paid. Ready to ship." },
        manage,
      ];
      break;
    case "return_requested":
      if (!request) return null;
      heading = `Return requested for order ${number}`;
      subject = heading;
      blocks = [units(request.items as unknown as { orderItemId: string; quantity: number }[]), { p: `Reason: ${clean(request.reason, 1000)}` }, manage];
      break;
    default:
      return null;
  }

  const toShop = kind === "new_order" || kind === "return_requested";
  const phone = clean(order.tenant.contactPhone, 40);
  const footer = toShop
    ? "Sent by ZYRO about your shop."
    : order.tenant.contactEmail
      ? `Questions? Reply to this email${phone ? ` or call ${phone}` : ""}.`
      : phone
        ? `Questions? Call ${shop} on ${phone}.`
        : `Sent by ZYRO for ${shop}.`;
  return {
    subject,
    text: toText(blocks, footer),
    html: toHtml(heading, blocks, footer),
    fromName: toShop ? undefined : shop,
    replyTo: toShop ? undefined : (order.tenant.contactEmail ?? undefined),
  };
}
