import { prismaUnscoped } from "../../lib/prisma";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { env } from "../../config/env";
import { logger } from "../../lib/logger";

/** Tells the owner of an account that its two-step login changed, in case it was not them. Never throws. */
export async function tellTwoFactorChanged(userId: string, on: boolean): Promise<void> {
  try {
    if (!emailStatus().configured) return;
    const user = await prismaUnscoped.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return;
    const heading = `Two-step login is ${on ? "on" : "off"}`;
    const about = on ? "Your ZYRO account now asks for a code from your app after your password." : "Your ZYRO account no longer asks for a code after your password.";
    const url = `${env.storefrontUrl.replace(/\/+$/, "")}/forgot-password`;
    await getEmailGateway().send({
      to: user.email,
      subject: heading,
      text: `${about}\n\nIf it was not you, choose a new password straight away:\n${url}`,
      html: emailHtml({ heading, blocks: [{ p: about }, { p: "If it was not you, choose a new password straight away." }, { button: "Reset password", url }], footer: "If it was you, there is nothing to do." }),
    });
  } catch (err) {
    logger.error({ err: (err as Error).message }, "[two-step login] could not send the notice");
  }
}
