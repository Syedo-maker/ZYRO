/** Once per run: every worker's PostgreSQL database exists and has all migrations. */
const { exec } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { BACKEND, forWorker } = require("./testDatabases");

const migrations = fs.readdirSync(path.join(BACKEND, "prisma/migrations"), { withFileTypes: true }).filter((e) => e.isDirectory()).length;

async function upToDate(url) {
  const db = new PrismaClient({ datasourceUrl: url, log: [] });
  try {
    const [row] = await db.$queryRawUnsafe("SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL");
    return row.n === migrations;
  } catch {
    return false; // No database or no tables yet.
  } finally {
    await db.$disconnect();
  }
}

/** Creates the database when it is missing, then applies what it lacks. */
const migrate = (url) =>
  new Promise((resolve, reject) =>
    exec("npx prisma migrate deploy", { cwd: BACKEND, env: { ...process.env, DATABASE_URL: url } }, (err, stdout, stderr) =>
      err ? reject(new Error(`Could not prepare a test database:\n${stdout}\n${stderr}`)) : resolve()
    )
  );

module.exports = async ({ maxWorkers }) => {
  if (maxWorkers > 15) throw new Error("At most 15 workers: each one uses its own numbered Redis database (1 to 15).");
  const urls = Array.from({ length: maxWorkers }, (_, i) => forWorker(i + 1).DATABASE_URL);
  await Promise.all(urls.map(async (url) => ((await upToDate(url)) ? undefined : migrate(url))));
};
