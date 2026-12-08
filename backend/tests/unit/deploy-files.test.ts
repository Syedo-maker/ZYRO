/**
 * render.yaml and frontend/vercel.json: they hold no secret, name settings the API accepts in
 * production, keep one Node version, and keep the routes in the order the site depends on.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkEnv, SECRET_NAMES } from "../../src/config/envCheck";

const root = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const render = read("render.yaml");
type Transform = { type: string; op: string; target: { key: string }; args: string; env?: string[] };
const vercel = JSON.parse(read("frontend/vercel.json")) as {
  routes: { src?: string; dest?: string; headers?: Record<string, string>; continue?: boolean; handle?: string; transforms?: Transform[] }[];
};

/** Every entry under envVars: its name, and its literal value if the file sets one. */
const entries = [...render.matchAll(/- key: (\w+)[^\n]*\n\s+(value: ([^\n]+)|sync: false|generateValue: true|fromDatabase:|fromService:)/g)].map((m) => ({
  name: m[1],
  value: m[3]?.replace(/^"|"$/g, ""),
}));

const placeholder = (name: string) =>
  name === "DATABASE_URL" ? "postgresql://db.example.com/app"
  : name === "MONGODB_URI" ? "mongodb://db.example.com/app"
  : name === "REDIS_URL" ? "redis://cache.example.com:6379"
  : /_URL$|CORS_ORIGIN/.test(name) ? "https://app.example.com"
  : name === "EMAIL_PROVIDER" ? "brevo"
  : name === "STORAGE_DRIVER" ? "local"
  : name === "PLAN_PRICES" ? '{"PRO":{"PKR":3000,"USD":12}}'
  : name === "PLAN_PAYMENT_METHODS" ? '{"PKR":[{"label":"Bank","accountTitle":"Owner","accountNumber":"1"}],"USD":[{"label":"Wise","accountTitle":"Owner","accountNumber":"2"}]}'
  : name === "PLAN_APPROVER_EMAILS" ? "approver@example.com"
  : name === "TWO_FACTOR_KEY" ? Buffer.alloc(32, 7).toString("base64") // the right shape; the real one is generated
  : "generated-or-entered-in-the-render-dashboard";

describe("render.yaml", () => {
  it("lists the settings", () => {
    expect(entries.length).toBeGreaterThan(15);
    expect(render.match(/- key: /g)).toHaveLength(entries.length);
  });

  it("starts in production with only what it names", () => {
    const source = Object.fromEntries(entries.map((e) => [e.name, e.value ?? placeholder(e.name)]));
    expect(checkEnv(source).errors).toEqual([]);
  });

  it("also starts with Azure Blob Storage", () => {
    const source = Object.fromEntries(entries.map((e) => [e.name, e.value ?? placeholder(e.name)]));
    expect(checkEnv({ ...source, STORAGE_DRIVER: "azure" }).errors).toEqual([]);
  });

  it("gives no secret a value", () => {
    const literal = entries.filter((e) => e.value !== undefined).map((e) => e.name);
    for (const name of [...SECRET_NAMES, "DATABASE_URL", "MONGODB_URI", "REDIS_URL"]) expect(literal).not.toContain(name);
    expect(render).not.toMatch(/sk_(live|test)_|whsec_|mongodb(\+srv)?:\/\/|postgres(ql)?:\/\/|rediss?:\/\//);
  });

  it("checks /health, deploys main, applies migrations before the server starts", () => {
    expect(render).toMatch(/healthCheckPath: \/health\n/);
    expect(render).toMatch(/branch: main\n/);
    expect(render).toMatch(/autoDeployTrigger: checksPass\n/);
    expect(render).toMatch(/startCommand: npx prisma migrate deploy && exec node /);
    expect(render).toMatch(/buildCommand: .*npx prisma generate && npm run build/);
  });

  it("uses the one pinned Node version", () => {
    const pinned = read(".node-version").trim();
    expect(entries.find((e) => e.name === "NODE_VERSION")?.value).toBe(pinned);
    for (const app of ["backend", "frontend"]) {
      expect(JSON.parse(read(`${app}/package.json`)).engines.node).toBe(`${pinned.split(".")[0]}.x`);
    }
  });
});

describe("frontend/vercel.json", () => {
  const forwards = vercel.routes.filter((r) => r.dest !== undefined);

  it("serves files first, then sends the API first and every other address to the app last", () => {
    const filesystem = vercel.routes.findIndex((r) => r.handle === "filesystem");
    expect(filesystem).toBeGreaterThan(0);
    expect(vercel.routes.slice(0, filesystem).every((r) => r.continue === true && r.dest === undefined)).toBe(true);
    expect(new RegExp(forwards[0].src!).test("/api/v1/stores/abc")).toBe(true);
    const last = forwards[forwards.length - 1];
    expect(last.dest).toBe("/index.html");
    expect(new RegExp(last.src!).test("/store/abc/products/1")).toBe(true);
    expect(new RegExp(last.src!).test("/assets/index.js")).toBe(false);
  });

  it("marks every request it forwards to the API with the secret from the EDGE_PROXY_SECRET setting", () => {
    const toApi = forwards.filter((r) => r.dest!.startsWith("https://"));
    expect(toApi.length).toBe(4);
    for (const route of toApi) {
      expect(route.transforms).toEqual([{ type: "request.headers", op: "set", target: { key: "x-zyro-edge" }, args: "$EDGE_PROXY_SECRET", env: ["EDGE_PROXY_SECRET"] }]);
    }
  });

  it("keeps the site's security headers and holds no secret", () => {
    const names = vercel.routes.flatMap((r) => Object.keys(r.headers ?? {}));
    for (const name of ["Content-Security-Policy", "Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]) expect(names).toContain(name);
    expect(read("frontend/vercel.json")).not.toMatch(/sk_(live|test)_|whsec_|mongodb|postgres|VITE_/);
  });
});
