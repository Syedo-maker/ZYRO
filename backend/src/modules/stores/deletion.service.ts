import { prismaUnscoped } from "../../lib/prisma";
import { password as passwordLib } from "../../lib/password";
import { emailStatus, getEmailGateway } from "../../lib/email";
import { emailHtml } from "../../lib/emailLayout";
import { env } from "../../config/env";
import { Errors } from "../../errors/AppError";
import { errorMessage, logger } from "../../lib/logger";
import { shippable } from "../orders/order.shippable";
import { deleteStore } from "../privacy/dataLifecycle.service";

/** Long enough to notice a mistake, or someone else's doing, and to change your mind. */
export const DAYS_UNTIL_DELETED = 30;

async function tell(to: string, subject: string, about: string, button?: { button: string; url: string }) {
  if (!emailStatus().configured) return;
  await getEmailGateway().send({
    to,
    subject,
    text: button ? `${about}\n\n${button.button}:\n${button.url}` : about,
    html: emailHtml({ heading: subject, blocks: [{ p: about }, ...(button ? [button] : [])], footer: "You get this because you own this shop on ZYRO." }),
  });
}

/** Deleting a shop for good: asked for with the password, done 30 days later, and stopped at any time before. */
export const deletionService = {
  async ask(storeId: string, userId: string, password: string, now = new Date()) {
    const user = await prismaUnscoped.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, passwordHash: true } });
    if (!(await passwordLib.verify(password, user.passwordHash))) throw Errors.validation("That is not your password.");
    const store = await prismaUnscoped.tenant.findUniqueOrThrow({ where: { id: storeId }, select: { name: true, deleteAt: true, stripeSubscriptionId: true } });
    if (store.deleteAt) return { deleteAt: store.deleteAt };
    if (store.stripeSubscriptionId) throw Errors.conflict("Cancel your plan first, in Plan and billing. Otherwise you would go on paying for it.");
    const waiting = await prismaUnscoped.order.count({ where: { tenantId: storeId, ...shippable } });
    if (waiting > 0) throw Errors.conflict(`${waiting === 1 ? "1 order is" : `${waiting} orders are`} still waiting to be sent. Send or cancel ${waiting === 1 ? "it" : "them"} first.`);
    const deleteAt = new Date(now.getTime() + DAYS_UNTIL_DELETED * 86_400_000);
    await prismaUnscoped.tenant.update({ where: { id: storeId }, data: { deleteAt, isOpen: false } });
    const day = deleteAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    void tell(user.email, `${store.name} will be deleted on ${day}`, `Your shop is closed now. On ${day} it is deleted for good, with its products, orders and customers. Until then you can keep it.`, {
      button: "Keep my shop",
      url: `${env.storefrontUrl.replace(/\/+$/, "")}/admin/settings`,
    }).catch((err) => logger.error({ err: errorMessage(err) }, "could not send the notice that a shop will be deleted"));
    return { deleteAt };
  },

  /** The shop stays closed: opening it again is its owner's next choice. */
  async stop(storeId: string): Promise<void> {
    await prismaUnscoped.tenant.update({ where: { id: storeId }, data: { deleteAt: null } });
  },

  /** Every shop whose day has come. One that fails is tried again at the next run. */
  async run(now = new Date()): Promise<number> {
    const due = await prismaUnscoped.tenant.findMany({ where: { deleteAt: { lte: now } }, select: { id: true, name: true, stripeSubscriptionId: true, owner: { select: { email: true } } }, take: 20 });
    let done = 0;
    for (const store of due) {
      try {
        if (store.stripeSubscriptionId) throw new Error("it has a subscription again");
        await deleteStore(store.id);
        done += 1;
        await tell(store.owner.email, `${store.name} is deleted`, "Your shop and everything in it was deleted, as you asked. Your account stays; you can delete that in Your account.");
      } catch (err) {
        logger.error({ err: errorMessage(err), tenantId: store.id }, "could not finish deleting a shop");
      }
    }
    return done;
  },
};
