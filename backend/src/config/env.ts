import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { checkEnv, EnvError, loadSecretFiles, parseOrigins } from "./envCheck";
import { readPlanPaymentSettings } from "./planPayments";
import { showcaseSlugFrom } from "../lib/demo";

// Settings come from backend/.env, by path, whichever folder the process was started from (the repo
// root, backend/, or a script's own folder). Variables already set in the environment win, which is
// how containers and Azure pass theirs; no .env file is shipped there. Secrets in it (the AI, Stripe
// and email keys) are read here only, and never logged.
loadDotenv({ path: path.resolve(__dirname, "../../.env") });

// Every setting is checked before anything starts (config/envCheck.ts): all problems are reported
// together, by variable name and purpose, never by value. Secrets may also come from `<NAME>_FILE`.
// In production this also refuses a weak JWT secret (anyone could forge a login token) and local
// file storage (a container's disk is thrown away on restart, so uploads would vanish).
const secretFileProblems = loadSecretFiles(process.env);
export const envReport = checkEnv(process.env);
if (secretFileProblems.length > 0 || envReport.errors.length > 0) {
  const error = new EnvError([...secretFileProblems, ...envReport.errors]);
  // A real start prints the list and stops, without a stack trace in the way; under a test runner
  // the error is thrown so the test can see it.
  if (process.env.JEST_WORKER_ID) throw error;
  console.error(error.message);
  process.exit(1);
}

function required(name: string): string {
  return process.env[name]!; // presence checked above
}

const num = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

const isProduction = envReport.isProduction;
const jwtAccessSecret = required("JWT_ACCESS_SECRET");
const storageDriver = process.env.STORAGE_DRIVER === "azure" ? "azure" : "local";

export const env = {
  isProduction,
  /** development, test, staging or production: a label for logs and error tracking (config/envCheck.ts). */
  appEnv: envReport.appEnv,
  port: Number(process.env.PORT ?? 5000),
  /** The web app's addresses (CORS_ORIGIN, comma-separated): the only sites allowed to call the API with credentials. */
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN ?? "http://localhost:5173"),
  /**
   * The sign-in cookie's SameSite. "lax" (the default) when the web app reaches the API on its own site
   * (the dev proxy, nginx, or a Vercel rewrite); "none" only when the browser calls the API on another site.
   */
  cookieSameSite: (process.env.COOKIE_SAME_SITE === "none" ? "none" : "lax") as "lax" | "none",
  databaseUrl: required("DATABASE_URL"),
  mongoUri: required("MONGODB_URI"),
  uploadsDir: process.env.UPLOADS_DIR ?? "uploads",
  publicUrl: process.env.PUBLIC_URL ?? "http://localhost:5000",
  // Where uploaded files live (lib/storage.ts). Product images are public; payment receipts and
  // voice notes are private and only ever handed out as short-lived signed links.
  storage: {
    driver: storageDriver as "local" | "azure",
    /** Local files on a host whose disk is temporary: the app tells people uploads may disappear. */
    demoOnly: storageDriver === "local" && process.env.UPLOADS_DEMO_ONLY === "true",
    /** The local driver's private area. Never served as static files. */
    privateDir: process.env.PRIVATE_UPLOADS_DIR ?? "uploads-private",
    /** How long a signed link to a private file works. Long enough for a merchant to review a
     *  page of receipts, short enough that a link copied out of the dashboard soon stops working. */
    privateLinkSeconds: num("PRIVATE_FILE_LINK_SECONDS", 60 * 60),
    /** Signs the local driver's private links. Derived from the JWT secret when not set, under its
     *  own label, so the two are never interchangeable. */
    signingSecret: process.env.FILE_SIGNING_SECRET ?? `zyro-file-links:${jwtAccessSecret}`,
    azure: {
      /** For the Azurite emulator, or an account key. Takes precedence over the account URL. */
      connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING,
      /** https://<account>.blob.core.windows.net, used with the container app's managed identity. */
      accountUrl: process.env.AZURE_STORAGE_ACCOUNT_URL,
      /** A user-assigned managed identity's client id; unset for a system-assigned one. */
      clientId: process.env.AZURE_CLIENT_ID,
      /** Where browsers fetch files from, when that differs from where the API reaches storage: a
       *  CDN or custom domain in front of Blob Storage, or the emulator's address as seen from the
       *  host. Links are rewritten to it; a SAS signature does not cover the host, so they still work. */
      publicBaseUrl: process.env.AZURE_STORAGE_PUBLIC_URL,
      publicContainer: process.env.AZURE_STORAGE_PUBLIC_CONTAINER ?? "public",
      privateContainer: process.env.AZURE_STORAGE_PRIVATE_CONTAINER ?? "private",
    },
  },
  redisUrl: process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
  // How the process starts and stops (lib/lifecycle.ts).
  lifecycle: {
    /** Every request is answered within this, or it gets a 503. The longest legitimate wait is an
     *  AI generation (AI_JOB_TIMEOUT_MS, 60 s), so this sits above it. */
    requestTimeoutMs: num("REQUEST_TIMEOUT_MS", 90_000),
    /** Time to finish in-flight work after SIGTERM. Below Container Apps' default 30 s, so the
     *  process exits by itself rather than being killed. */
    shutdownGraceMs: num("SHUTDOWN_GRACE_MS", 25_000),
    /** Each dependency in the readiness probe must answer within this. */
    readinessTimeoutMs: num("READINESS_TIMEOUT_MS", 2_000),
  },
  // The background jobs (AI generations, cart recovery, the weekly advisor and trend reports).
  // In production they run in their own container (src/worker.ts), so they scale and restart apart
  // from the API; on a developer's machine they run inside the API so one command starts everything.
  workers: {
    inProcess: process.env.RUN_WORKERS_IN_API ? process.env.RUN_WORKERS_IN_API === "true" : !isProduction,
    /** The worker container's own health endpoint. */
    healthPort: Number(process.env.WORKER_HEALTH_PORT ?? 5001),
  },
  cartTtlSeconds: Number(process.env.CART_TTL_SECONDS ?? 7 * 24 * 60 * 60),
  // How many reverse proxies sit in front of the API (0 = none). Needed so rate limits see
  // each visitor's real IP instead of the proxy's; leave at 0 when clients connect directly.
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  /** Shared with the web host (Vercel), which sends it on every request it forwards (middleware/edgeProxy.middleware.ts). */
  edgeProxySecret: process.env.EDGE_PROXY_SECRET?.trim() ?? "",
  /** Encrypts platform admins' two-step login secrets: 32 random bytes as base64 (modules/adminSecurity). Unset: two-step login cannot be turned on. */
  twoFactorKey: process.env.TWO_FACTOR_KEY?.trim() ?? "",
  /** The web host's API, so a shop can use its own domain (lib/domainHost.ts). Unset: no plan offers it. */
  domains: {
    token: process.env.VERCEL_TOKEN?.trim() ?? "",
    project: process.env.VERCEL_PROJECT_ID?.trim() ?? "",
    team: process.env.VERCEL_TEAM_ID?.trim() ?? "",
  },
  /** Redirect plain HTTP to https on PUBLIC_URL's host (middleware/httpsOnly.middleware.ts). Off by default. */
  forceHttps: process.env.FORCE_HTTPS === "true",
  /** Largest JSON (and Stripe webhook) body accepted. Express's own default, made explicit. */
  requestBodyLimit: process.env.REQUEST_BODY_LIMIT?.trim() || "100kb",
  /** MongoDB connection pool per process; unset keeps the driver's default (100). */
  mongoMaxPoolSize: process.env.MONGO_MAX_POOL_SIZE ? Number(process.env.MONGO_MAX_POOL_SIZE) : undefined,
  // Abuse protection, backed by Redis so limits survive restarts and are shared between servers.
  rateLimit: {
    enabled: process.env.RATE_LIMIT_ENABLED !== "false",
    prefix: process.env.RATE_LIMIT_PREFIX ?? "rl:",
    windowMinutes: num("RATE_LIMIT_WINDOW_MINUTES", 15),
    /** Failed logins allowed per email and IP per window before that pair is blocked. */
    loginMax: num("RATE_LIMIT_LOGIN_MAX", 5),
    /** Failed logins allowed per IP across all emails per window (credential stuffing). */
    loginIpMax: num("RATE_LIMIT_LOGIN_IP_MAX", 30),
    /** Failed logins per email per window from any address: the email is then locked until the window ends. */
    loginEmailMax: num("RATE_LIMIT_LOGIN_EMAIL_MAX", 10),
    /** Registrations allowed per IP per hour. */
    registerMax: num("RATE_LIMIT_REGISTER_MAX", 20),
    /** Silent-login refresh calls per IP per window (one per page load). */
    refreshMax: num("RATE_LIMIT_REFRESH_MAX", 600),
    /** Discount codes that turn out to be wrong, per IP per window: stops guessing codes. */
    discountMax: num("RATE_LIMIT_DISCOUNT_MAX", 20),
    /** Reviews written, edited or deleted per person per hour. */
    reviewMax: num("RATE_LIMIT_REVIEW_MAX", 10),
    /** "Forgot password" requests per IP per window, and per email per hour (B1). */
    forgotIpMax: num("RATE_LIMIT_FORGOT_IP_MAX", 5),
    forgotEmailMax: num("RATE_LIMIT_FORGOT_EMAIL_MAX", 3),
    /** Password resets tried (with a link) per IP per window. */
    resetMax: num("RATE_LIMIT_RESET_MAX", 10),
    /** Emails asking to confirm an address, per account per hour. */
    confirmEmailMax: num("RATE_LIMIT_CONFIRM_EMAIL_MAX", 5),
    /** Staff invitations sent per shop per hour. */
    staffInviteMax: num("RATE_LIMIT_STAFF_INVITE_MAX", 20),
    /** Test copies of an email to customers, per shop per hour. */
    campaignTestMax: num("RATE_LIMIT_CAMPAIGN_TEST_MAX", 20),
    /** Chat messages sent to the AI shopping assistant per person per minute. */
    chatMax: num("RATE_LIMIT_CHAT_MAX", 10),
    /** Chat messages per IP per minute across every shopper on that address (above chatMax). */
    chatIpMax: num("RATE_LIMIT_CHAT_IP_MAX", 60),
    /** Payment-failure help requests per IP per hour (an unknown failure is explained by the platform-paid AI). */
    helpMax: num("RATE_LIMIT_HELP_MAX", 20),
    /** Theme Studio design-assistant requests per person per minute (Store Themes). */
    themeAiMax: num("RATE_LIMIT_THEME_AI_MAX", 6),
    /** Theme Studio design-assistant requests per store per hour, whoever sends them. */
    themeAiStoreMax: num("RATE_LIMIT_THEME_AI_STORE_MAX", 40),
    /** Plan payment uploads and submissions, per store and per person per hour (Pro plan payments). */
    planPaymentMax: num("RATE_LIMIT_PLAN_PAYMENT_MAX", 10),
    /** "Send feedback" messages per address per hour (the address is only ever kept as a salted hash). */
    feedbackIpMax: num("RATE_LIMIT_FEEDBACK_IP_MAX", 5),
    clientErrorMax: num("RATE_LIMIT_CLIENT_ERROR_MAX", 20),
    /** "Send feedback" messages per signed-in account per day. */
    feedbackUserMax: num("RATE_LIMIT_FEEDBACK_USER_MAX", 10),
    /** All API requests per IP per minute. */
    apiMax: num("RATE_LIMIT_API_MAX", 600),
  },
  // Countries a shopper may ship to, as ISO codes. A single list for every store for now;
  // it belongs in per-store settings once those exist.
  shippingCountries: (process.env.SHIPPING_COUNTRIES ?? "US,CA,GB,AU,DE,FR,PK,AE")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean),
  // Where shoppers land after Stripe Checkout. Defaults to the storefront's own origin.
  storefrontUrl: process.env.STOREFRONT_URL ?? parseOrigins(process.env.CORS_ORIGIN ?? "")[0] ?? "http://localhost:5173",
  // Stripe is optional at startup so the rest of the API runs without keys; the checkout
  // and webhook endpoints answer 503 until these are set.
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    // Off unless switched on by name: there is one Stripe account, ZYRO's own, so a shopper's card
    // payment would reach ZYRO and not the shop. Plan billing does not depend on this.
    shopperCards: process.env.SHOPPER_CARD_PAYMENTS === "true",
  },
  jwt: {
    accessSecret: jwtAccessSecret,
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? "15m",
    refreshExpiresInDays: Number(process.env.JWT_REFRESH_EXPIRES_IN_DAYS ?? 7),
  },
  // AI Orchestrator (Implementation_Plan.md Phase 4). Optional at startup, like Stripe: the
  // rest of the API runs without a key, and AI endpoints answer 503 until it is set.
  ai: {
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    // The fallback provider (optional): tried only when the primary one fails. Its models per tier.
    openAiApiKey: process.env.OPENAI_API_KEY,
    openAiModels: {
      fast: process.env.OPENAI_MODEL_FAST ?? "gpt-4.1-mini",
      standard: process.env.OPENAI_MODEL_STANDARD ?? "gpt-4.1",
    },
    /** Which providers to try, in order, among those with a key. */
    providerOrder: (process.env.AI_PROVIDER_ORDER ?? "anthropic,openai")
      .split(",")
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean),
    // Cost control (Part A): each kind of request uses the cheapest model that does it well
    // (lib/aiModels.ts decides which). "fast" is for short structured outputs and chat replies,
    // "standard" for writing a merchant will publish. Neither needs the largest model; setting
    // AI_MODEL_STANDARD=claude-opus-5 upgrades the writing tasks in one line, and the plan
    // prices in lib/plans.ts must then be re-checked (they are, at startup, against the
    // ceilings there).
    models: {
      fast: process.env.AI_MODEL_FAST ?? "claude-haiku-4-5",
      standard: process.env.AI_MODEL_STANDARD ?? process.env.AI_MODEL ?? "claude-sonnet-5",
    },
    /** A prompt (system plus caller text) longer than this is cut, so no one call can cost more than the ceilings in lib/plans.ts assume. About 4,000 tokens. */
    maxPromptChars: num("AI_MAX_PROMPT_CHARS", 16_000),
    /** Identical requests for a repeatable task are answered from Redis for this long, without a new AI call or quota. 0 turns caching off. */
    cacheSeconds: Number(process.env.AI_CACHE_SECONDS ?? 24 * 60 * 60),
    /** The FREE plan's monthly allowance (see lib/plans.ts; Pro and Business have their own). */
    monthlyGenerationsLimit: num("AI_MONTHLY_GENERATIONS_LIMIT", 15),
    monthlyChatMessagesLimit: num("AI_MONTHLY_CHAT_MESSAGES_LIMIT", 40),
    /** How long a caller of generate() waits for the BullMQ job before giving up. */
    jobTimeoutMs: num("AI_JOB_TIMEOUT_MS", 60_000),
    /** AI answers one worker process waits on at once (lib/aiQueue.ts). */
    workerConcurrency: num("AI_WORKER_CONCURRENCY", 4),
  },
  // Plans and billing (Part A, revenue model). Stripe Billing uses the same Stripe keys as
  // checkout above; the plan catalog itself is in lib/plans.ts.
  billing: {
    /** A paid plan keeps working this long after its paid period ends, so a renewal webhook that
     *  arrives a little late does not flicker the store down to Free. After it, the store is Free. */
    graceHours: num("PLAN_GRACE_HOURS", 24),
  },
  /** Paying the platform by hand for a plan, with a person approving (config/planPayments.ts). */
  planPayments: readPlanPaymentSettings(process.env).settings,
  // Abandoned-cart recovery (Implementation_Plan.md Phase 5, Module 7 remainder).
  /** Product Scout (2026-10-22): the privacy rules for the platform-wide product trends. */
  scout: {
    /** Fewest different stores a published figure may come from; never below 2. */
    minStores: Math.max(2, Math.floor(Number(process.env.SCOUT_MIN_STORES ?? 3) || 3)),
    /** Largest share of a figure's units one store may hold, between 0.3 and 0.95. */
    maxShare: Math.min(0.95, Math.max(0.3, Number(process.env.SCOUT_MAX_STORE_SHARE ?? 0.6) || 0.6)),
    /** Largest share the two biggest stores may hold together, between 0.5 and 0.99. */
    maxTopTwoShare: Math.min(0.99, Math.max(0.5, Number(process.env.SCOUT_MAX_TOP_TWO_SHARE ?? 0.85) || 0.85)),
  },
  /**
   * The one demo store the public shop directory lists, marked as a demo and after every real shop
   * (lib/demo.ts showcaseSlugFrom): demo-scout-video-showcase unless DIRECTORY_SHOWCASE_DEMO_SLUG
   * names another demo store or says "off". Other demo stores are never listed.
   */
  directoryShowcaseSlug: showcaseSlugFrom(process.env.DIRECTORY_SHOWCASE_DEMO_SLUG),
  cartRecovery: {
    /** A cart with no activity for this long is "abandoned" (the plan's own example: 2 hours). */
    abandonedAfterHours: num("CART_RECOVERY_ABANDONED_AFTER_HOURS", 2),
    /** How often the repeatable BullMQ job re-scans Redis for newly-abandoned carts. */
    scanIntervalHours: num("CART_RECOVERY_SCAN_INTERVAL_HOURS", 1),
    /** A cart is not emailed again within this long of its last recovery email, even if the
     *  job keeps finding it still abandoned on every later scan. */
    cooldownHours: num("CART_RECOVERY_COOLDOWN_HOURS", 24),
  },
  // Transactional email (recovery emails only, so far). Optional at startup, like Stripe and the
  // AI orchestrator: the scan job runs and logs "would have sent" without a real send until set.
  email: {
    /** Which provider lib/email.ts sends through; each names the settings it needs there. */
    provider: (process.env.EMAIL_PROVIDER?.trim() || "sendgrid").toLowerCase(),
    sendgridApiKey: process.env.SENDGRID_API_KEY,
    brevoApiKey: process.env.BREVO_API_KEY,
    brevoFromEmail: process.env.BREVO_FROM_EMAIL,
    /** The name shown with the Brevo sender address. */
    brevoFromName: process.env.BREVO_FROM_NAME?.trim() || "ZYRO",
    fromEmail: process.env.SENDGRID_FROM_EMAIL,
  },
  // Recommendation microservice (Implementation_Plan.md Phase 6): a separate Python process.
  // Optional at startup like Stripe and the AI key: without a URL and token the store works as
  // before, recommendations come back empty, and the assistant falls back to keyword matching.
  recommendation: {
    url: process.env.RECOMMENDATION_SERVICE_URL,
    token: process.env.RECOMMENDATION_SERVICE_TOKEN,
    /** A shopper is waiting on the product page, so a slow service is given up on quickly. */
    timeoutMs: num("RECOMMENDATION_TIMEOUT_MS", 4000),
    /** How long a computed recommendation list is reused before the service is asked again. */
    cacheSeconds: num("RECOMMENDATION_CACHE_SECONDS", 60),
  },
  // AI business insights (Implementation_Plan.md Phase 5, the last item).
  insights: {
    /** A product with no InventoryLevel.lowStockThreshold set (Phase 0 schema, never wired up
     *  before this) falls back to this fixed floor. */
    lowStockFallbackThreshold: num("LOW_STOCK_FALLBACK_THRESHOLD", 5),
    /** How many days of recent sales the demand forecast averages a daily sell-through rate over. */
    velocityWindowDays: num("INSIGHTS_VELOCITY_WINDOW_DAYS", 14),
    /** A product forecast to run out within this many days is flagged, even above its threshold. */
    forecastDaysThreshold: num("INSIGHTS_FORECAST_DAYS_THRESHOLD", 7),
    /** GET /stores/:id/insights reports the cached write-up stale once it is this many hours old. */
    staleAfterHours: num("INSIGHTS_STALE_AFTER_HOURS", 24),
  },
};
