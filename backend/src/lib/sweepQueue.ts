import { Queue, Worker } from "bullmq";
import { getBullRedis } from "./redis";
import { errorMessage, logger } from "./logger";

/**
 * A background job whose work is recorded in the database: the queue only says "look now", and a repeating
 * sweep looks again anyway, so a lost job costs minutes and never the work itself. One run at a time.
 */
export function sweepQueue({ name, everyMs, run }: { name: string; everyMs: number; run: () => Promise<unknown> }) {
  let queue: Queue | undefined;
  let worker: Worker | undefined;
  const get = () => (queue ??= new Queue(name, { connection: getBullRedis(), defaultJobOptions: { removeOnComplete: true, removeOnFail: 50 } }));
  return {
    queue: get,
    /** Runs it soon. The delay is long enough for the transaction that made the work to commit. */
    wake(): void {
      get().add("run", {}, { delay: 1000 }).catch((err) => logger.warn({ err: errorMessage(err), queue: name }, "could not wake a background job; the next sweep does it"));
    },
    async schedule(): Promise<void> {
      await get().upsertJobScheduler(`${name}-sweep`, { every: everyMs }, { name: "sweep" });
    },
    start(): void {
      if (worker) return;
      worker = new Worker(name, async () => run(), { connection: getBullRedis(), concurrency: 1 });
      worker.on("error", (err) => logger.error({ err: err.message, queue: name }, "background worker error"));
      worker.on("failed", (_job, err) => logger.error({ err: err.message, queue: name }, "a background job failed"));
    },
    async close(): Promise<void> {
      await worker?.close();
      await queue?.close();
      worker = undefined;
      queue = undefined;
    },
  };
}
