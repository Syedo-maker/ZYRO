import { Errors } from "../../errors/AppError";
import { errorMessage, logger } from "../../lib/logger";
import { mayRetry, QUEUES } from "../../lib/queues";

const SHOWN = 5;
/** Redis that does not answer must not keep the page waiting: BullMQ itself would wait for ever. */
const PATIENCE_MS = 3000;

const orGiveUp = <T>(work: Promise<T>): Promise<T> => {
  let timer: NodeJS.Timeout;
  return Promise.race([work, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("the queues did not answer")), PATIENCE_MS)))]).finally(() => clearTimeout(timer));
};

/** The first line only, and nobody's address: a mail server repeats it in its refusal. */
const whyOf = (reason: string | undefined) => (reason ?? "").split("\n")[0].replace(/[^\s<>"'(]+@[^\s<>"')]+/g, "[email]").slice(0, 200) || "No reason was given";

function queueOf(name: string) {
  const get = Object.hasOwn(QUEUES, name) ? QUEUES[name] : undefined;
  if (!get) throw Errors.notFound("Queue");
  return get();
}

/** The work ZYRO does in the background. Never a job's contents: they can hold a customer's words. */
export const jobsService = {
  async list() {
    const queues = Object.entries(QUEUES).map(async ([name, get]) => {
      const queue = get();
      const [counts, failed] = await Promise.all([queue.getJobCounts("waiting", "active", "failed"), queue.getFailed(0, SHOWN - 1)]);
      return {
        name,
        waiting: counts.waiting + counts.active,
        failed: counts.failed,
        mayRetry: mayRetry(name),
        failures: failed.map((j) => ({ id: String(j.id), why: whyOf(j.failedReason), at: new Date(j.finishedOn ?? j.timestamp) })),
      };
    });
    return { data: await orGiveUp(Promise.all(queues)) };
  },

  /** How many failed jobs somebody should look at; null when that cannot be told right now. */
  async failedCount(): Promise<number | null> {
    try {
      const counts = await orGiveUp(Promise.all(Object.entries(QUEUES).filter(([name]) => mayRetry(name)).map(([, get]) => get().getFailedCount())));
      return counts.reduce((a, b) => a + b, 0);
    } catch (err) {
      logger.warn({ err: errorMessage(err) }, "could not count the failed jobs");
      return null;
    }
  },

  async retry(name: string) {
    const queue = queueOf(name);
    if (!mayRetry(name)) throw Errors.conflict("AI answers are not made again: the person who asked has already been told.");
    const jobs = await queue.getFailed();
    // One that is gone or already running again since the list was read is no reason to stop.
    const done = await Promise.allSettled(jobs.map((j) => j.retry()));
    return { count: done.filter((d) => d.status === "fulfilled").length };
  },

  async clear(name: string) {
    return { count: (await queueOf(name).clean(0, 10_000, "failed")).length };
  },
};
