import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { errorMessage, logger } from "../../lib/logger";

/** A short notice to a shop's owner. Never fails what it is about. */
export async function tellOwner(to: string, subject: string, about: string, button?: { button: string; url: string }): Promise<void> {
  if (!emailStatus().configured) return;
  try {
    await getEmailGateway().send({
      to,
      subject,
      text: button ? `${about}\n\n${button.button}:\n${button.url}` : about,
      html: emailHtml({ heading: subject, blocks: [{ p: about }, ...(button ? [button] : [])], footer: "You get this because you own this shop on ZYRO." }),
    });
  } catch (err) {
    logger.error({ err: errorMessage(err), subject }, "could not send a notice to a shop's owner");
  }
}
