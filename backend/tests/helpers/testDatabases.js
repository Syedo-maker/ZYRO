/**
 * Tests never touch the databases named in backend/.env: a developer's demo shop lives there. Each
 * Jest worker gets its own PostgreSQL and MongoDB database (<name>_test_<worker>) and its own Redis
 * database number, on the same servers, so test files can also run side by side.
 */
const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");

const BACKEND = path.resolve(__dirname, "../..");
const URLS = ["DATABASE_URL", "MONGODB_URI", "REDIS_URL"];

/** The addresses from the environment, or backend/.env, exactly as the app would read them. */
function configured() {
  const file = path.join(BACKEND, ".env");
  const fromFile = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
  return Object.fromEntries(URLS.map((name) => [name, process.env[name] ?? fromFile[name]]));
}

/** The same servers, with this worker's own databases. */
function forWorker(worker, base = configured()) {
  const withName = (raw, name) => {
    const url = new URL(raw);
    url.pathname = `/${name(url.pathname.slice(1))}`;
    return url.toString();
  };
  const testName = (name) => `${name || "zyro"}_test_${worker}`;
  return {
    DATABASE_URL: withName(base.DATABASE_URL, testName),
    MONGODB_URI: withName(base.MONGODB_URI, testName),
    // Redis has 16 numbered databases; 0 is the one development uses.
    REDIS_URL: withName(base.REDIS_URL ?? "redis://127.0.0.1:6379", () => String(worker)),
  };
}

module.exports = { BACKEND, forWorker };
