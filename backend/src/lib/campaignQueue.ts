import { sendCampaignEmails, setCampaignWake } from "../modules/campaigns/campaign.sender";
import { sweepQueue } from "./sweepQueue";

/** Emails to customers. Apart from the order emails, so a large campaign never holds up a receipt. */
export const campaignQueue = sweepQueue({ name: process.env.CAMPAIGN_QUEUE_NAME ?? "campaign-emails", everyMs: 5 * 60 * 1000, run: () => sendCampaignEmails() });

/** Called by every process that can start a campaign. */
export const wakeCampaignsFromHere = () => setCampaignWake(() => campaignQueue.wake());
