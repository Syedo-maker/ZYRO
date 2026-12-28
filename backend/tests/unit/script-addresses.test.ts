/**
 * The backend's scripts must be told which API to use: none may fall back to the usual local ports
 * (5000 and 5173), so a script never reaches the local servers by accident. On 28 Dec 2026
 * `npm run demo:videos:add` used its default http://localhost:5000 and signed in to the owner's own
 * running server, which wrote a session row in their local database.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const BACKEND = path.resolve(__dirname, "../..");
const SCRIPTS = path.join(BACKEND, "scripts");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|mjs|js|cjs)$/.test(name) ? [p] : [];
  });
}

// A default address: `?? "http://localhost:5000..."` or `|| 'http://127.0.0.1:5173...'`.
const DEFAULT_TO_LOCAL_PORT = /(\?\?|\|\|)\s*["'`]https?:\/\/(localhost|127\.0\.0\.1):(5000|5173)\b/;

describe("backend scripts need the API address given to them", () => {
  test("no script has a default address on port 5000 or 5173", () => {
    const found = files(SCRIPTS).flatMap((file) =>
      readFileSync(file, "utf8")
        .split("\n")
        .map((line, i) => ({ line, at: `${path.relative(BACKEND, file)}:${i + 1}` }))
        .filter(({ line }) => !/^\s*(\/\/|\*)/.test(line) && DEFAULT_TO_LOCAL_PORT.test(line))
        .map(({ at }) => at),
    );
    expect(found).toEqual([]);
  });

  test("the check reads the scripts", () => {
    expect(files(SCRIPTS).some((f) => f.endsWith("demo-videos.ts"))).toBe(true);
  });

  test('"demo-videos add" without DEMO_API stops with a clear message, before touching anything', () => {
    // Every database points at port 1, where nothing listens, so even a script that ignored the rule
    // could not reach a real server. DEMO_API is left out on purpose.
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.DEMO_API;
    delete env.ZYRO_DEMO_SEED;
    Object.assign(env, {
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://nobody:nothing@127.0.0.1:1/none",
      MONGODB_URI: "mongodb://127.0.0.1:1/none",
      REDIS_URL: "redis://127.0.0.1:1",
      JWT_ACCESS_SECRET: "test-only-not-a-real-secret-0123456789abcdef",
    });
    const run = spawnSync(process.execPath, ["--import", "tsx", "scripts/demo-videos.ts", "add"], {
      cwd: BACKEND,
      env,
      encoding: "utf8",
      timeout: 90000,
    });
    const said = `${run.stdout}\n${run.stderr}`;
    expect(said).toMatch(/DEMO_API is not set/);
    expect(said).toMatch(/DEMO_API=http:\/\/localhost:<the API's port>\/api\/v1/);
    expect(run.status).toBe(1);
  });
});
