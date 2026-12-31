import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";

// Cost factor 12, per Implementation_Plan.md Phase 1.
const SALT_ROUNDS = 12;

// bcrypt only reads the first 72 bytes of a password, so anything longer would be silently
// truncated. Registration rejects longer passwords instead (auth.validation.ts).
export const MAX_PASSWORD_BYTES = 72;

/**
 * One check takes about a third of a second of pure calculation. On the main thread it stopped every
 * other request for that long (load test, 2026-12-31: 20 people logging in waited 7 seconds, and so did
 * every shopper), so it runs on a few threads of its own. They start with the first password and never
 * keep the process alive.
 */
const THREADS = Math.min(4, Math.max(1, availableParallelism() - 1));
const THREAD_CODE = `
  const { parentPort, workerData } = require("node:worker_threads");
  const bcrypt = require(workerData);
  parentPort.on("message", ({ id, plain, hash, rounds }) => {
    try {
      parentPort.postMessage({ id, value: hash === undefined ? bcrypt.hashSync(plain, rounds) : bcrypt.compareSync(plain, hash) });
    } catch (err) {
      parentPort.postMessage({ id, error: String(err && err.message) });
    }
  });`;

type Job = { resolve: (value: never) => void; reject: (err: Error) => void };
type Thread = { worker: Worker; jobs: Map<number, Job> };
const threads: Thread[] = [];
let nextId = 0;

function start(): Thread {
  const thread: Thread = { worker: new Worker(THREAD_CODE, { eval: true, workerData: require.resolve("bcryptjs") }), jobs: new Map() };
  thread.worker.on("message", ({ id, value, error }: { id: number; value: never; error?: string }) => {
    const job = thread.jobs.get(id);
    thread.jobs.delete(id);
    if (thread.jobs.size === 0) thread.worker.unref();
    if (error === undefined) job?.resolve(value);
    else job?.reject(new Error(error));
  });
  // A thread that dies takes its waiting checks with it; the next password starts a new one.
  const lost = (err: Error) => {
    if (threads.includes(thread)) threads.splice(threads.indexOf(thread), 1);
    for (const job of thread.jobs.values()) job.reject(err);
    thread.jobs.clear();
  };
  thread.worker.on("error", lost);
  thread.worker.on("exit", () => lost(new Error("The password thread stopped")));
  threads.push(thread);
  return thread;
}

function run<T>(job: { plain: string; hash?: string; rounds?: number }): Promise<T> {
  const idle = threads.find((t) => t.jobs.size === 0);
  const thread = idle ?? (threads.length < THREADS ? start() : threads.reduce((a, b) => (b.jobs.size < a.jobs.size ? b : a)));
  return new Promise<T>((resolve, reject) => {
    const id = nextId++;
    thread.jobs.set(id, { resolve: resolve as Job["resolve"], reject });
    thread.worker.ref();
    thread.worker.postMessage({ id, ...job });
  });
}

let dummyHash: Promise<string> | undefined;

export const password = {
  hash: (plain: string): Promise<string> => run({ plain, rounds: SALT_ROUNDS }),
  verify: (plain: string, hash: string): Promise<boolean> => run({ plain, hash }),

  /**
   * Spends the same time as a real password check. Called when a login names an email that
   * has no account, so the response time does not reveal which emails are registered.
   */
  async burnTime(plain: string): Promise<void> {
    dummyHash ??= password.hash("zyro-timing-equalizer");
    await password.verify(plain, await dummyHash);
  },
};
