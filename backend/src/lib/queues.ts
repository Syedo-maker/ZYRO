import type { Queue } from "bullmq";
import { getAdvisorQueue } from "./advisorQueue";
import { getAiQueue } from "./aiQueue";
import { campaignQueue } from "./campaignQueue";
import { getCartRecoveryQueue } from "./cartRecoveryQueue";
import { getEmailQueue } from "./emailQueue";
import { getPlanPaymentsQueue } from "./planPaymentsQueue";
import { getProductScoutQueue } from "./productScoutQueue";
import { getTrendsQueue } from "./trendsQueue";
import { upkeepQueue } from "./upkeepQueue";

/**
 * Every background queue, by the name an operator uses: the metrics, `npm run queues` and Platform,
 * Background jobs all read this list.
 */
export const QUEUES: Record<string, () => Queue> = {
  "order-emails": getEmailQueue,
  "campaign-emails": campaignQueue.queue,
  "cart-recovery": getCartRecoveryQueue,
  "plan-payments": getPlanPaymentsQueue,
  ai: getAiQueue as () => Queue,
  advisor: getAdvisorQueue,
  trends: getTrendsQueue,
  "product-scout": getProductScoutQueue,
  upkeep: upkeepQueue.queue,
};

/**
 * An AI job answered a request that was already told it failed (and given its allowance back), so doing it
 * again would pay for an answer nobody receives.
 */
export const mayRetry = (name: string) => name !== "ai";
