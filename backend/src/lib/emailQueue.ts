import { Queue, Worker } from "bullmq";
import { getBullRedis } from "./redis";
import { errorMessage, logger } from "./logger";
import { sendDueEmails, setEmailWake } from "../modules/messages/outbox.service";

/**
 * Sends the order emails waiting in the outbox (modules/messages). The outbox in the database is the
 * record; this queue only says "look now". A lost job costs minutes, never an email: the sweep below
 * looks again anyway.
 */
export const EMAIL_QUEUE_NAME = process.env.EMAIL_QUEUE_NAME ?? "order-emails";
const SCHEDULER_ID = "order-emails-sweep";
const SWEEP_MS = 5 * 60 * 1000;
/** Long enough for the transaction that queued the email to commit. */
const WAKE_DELAY_MS = 2000;

let queue: Queue | undefined;
let worker: Worker | undefined;

export function getEmailQueue(): Queue {
  queue ??= new Queue(EMAIL_QUEUE_NAME, { connection: getBullRedis(), defaultJobOptions: { removeOnComplete: true, removeOnFail: 50 } });
  return queue;
}

/** Called by every process that writes orders: one job is enough for everything queued in the same few seconds. */
export function wakeEmailsFromHere(): void {
  let waiting = false;
  setEmailWake(() => {
    if (waiting) return;
    waiting = true;
    setTimeout(() => (waiting = false), 500).unref();
    getEmailQueue()
      .add("send", {}, { delay: WAKE_DELAY_MS })
      .catch((err) => logger.warn({ err: errorMessage(err) }, "could not wake the email worker; the next sweep sends it"));
  });
}

export async function scheduleEmails(): Promise<void> {
  await getEmailQueue().upsertJobScheduler(SCHEDULER_ID, { every: SWEEP_MS }, { name: "sweep" });
}

export function startEmailWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(EMAIL_QUEUE_NAME, async () => sendDueEmails(), { connection: getBullRedis(), concurrency: 1 });
  worker.on("error", (err) => logger.error({ err: err.message }, "email worker error"));
  worker.on("failed", (_job, err) => logger.error({ err: err.message }, "sending order emails failed"));
  return worker;
}

export async function closeEmailQueue(): Promise<void> {
  await worker?.close();
  await queue?.close();
  worker = undefined;
  queue = undefined;
}
