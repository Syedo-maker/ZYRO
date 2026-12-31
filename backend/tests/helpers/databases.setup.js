/** Before each test file loads: point the app at this worker's own databases. */
const { forWorker } = require("./testDatabases");

Object.assign(process.env, forWorker(Number(process.env.JEST_WORKER_ID ?? 1)));
