import { onScrape } from "./metrics";

let registered = false;

/**
 * zyro_queue_jobs{queue, state}: how many jobs each background queue holds, read from Redis when
 * the metrics are scraped. A growing "waiting" count is a backlog (the worker is down or too slow);
 * a growing "failed" count is jobs that need a look (Platform, Background jobs, or npm run queues).
 */
export function registerQueueMetrics() {
  if (registered) return;
  registered = true;
  onScrape("zyro_queue_jobs", "Background jobs per queue and state.", ["queue", "state"], async (set) => {
    const { QUEUES } = await import("./queues");
    for (const [name, get] of Object.entries(QUEUES)) {
      const counts = await get().getJobCounts("waiting", "active", "delayed", "failed");
      for (const [state, value] of Object.entries(counts)) set({ queue: name, state }, value);
    }
  });
}
