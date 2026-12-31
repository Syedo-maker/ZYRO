/** The one look every ZYRO email has: a lime heading, black text on white and one black button. Only
 *  inline styles and tables, which is what mail apps agree on. Everything passed in is escaped here. */
export type EmailBlock =
  | { p: string }
  | { lines: { label: string; value: string }[] }
  | { button: string; url: string };

const BLACK = "#030407";
const LIME = "#d4ff24";
const SANS = "-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif";
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** `from` is the name at the top: the shop on an email to a shopper, otherwise ZYRO. */
export function emailHtml({ from = "ZYRO.", heading, blocks, footer, footerLink }: { from?: string; heading: string; blocks: EmailBlock[]; footer: string; footerLink?: { text: string; url: string } }): string {
  const part = (b: EmailBlock) => {
    if ("p" in b) return `<p style="margin:0 0 16px">${escape(b.p)}</p>`;
    if ("button" in b)
      return `<p style="margin:28px 0"><a href="${escape(b.url)}" style="display:inline-block;background:${BLACK};color:${LIME};text-decoration:none;padding:14px 28px;border-radius:999px;font-weight:600">${escape(b.button)}</a></p>`;
    return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 20px">${b.lines
      .map(
        (l) =>
          `<tr><td style="padding:10px 12px 10px 0;border-bottom:1px solid #e3e5dc">${escape(l.label)}</td><td style="padding:10px 0;border-bottom:1px solid #e3e5dc;text-align:right;white-space:nowrap">${escape(l.value)}</td></tr>`,
      )
      .join("")}</table>`;
  };
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"></head>` +
    `<body style="margin:0;background:#fff;color:${BLACK};font:16px/1.5 ${SANS}"><div style="max-width:560px;margin:0 auto;padding:24px 16px">` +
    `<div style="background:${LIME};color:${BLACK};border-radius:20px;padding:24px 24px 28px"><p style="margin:0 0 40px;font-weight:800;font-size:18px">${escape(from)}</p>` +
    `<h1 style="font:400 36px/1.05 Georgia,Times New Roman,serif;letter-spacing:-0.5px;margin:0">${escape(heading)}</h1></div>` +
    `<div style="padding:28px 8px 0">${blocks.map(part).join("")}<p style="margin:32px 0 0;color:#5b5f55;font-size:14px">${escape(footer)}${footerLink ? ` <a href="${escape(footerLink.url)}" style="color:${BLACK}">${escape(footerLink.text)}</a>` : ""}</p></div></div></body></html>`
  );
}
