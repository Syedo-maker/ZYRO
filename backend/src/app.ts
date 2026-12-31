import { randomUUID } from "node:crypto";
import express, { ErrorRequestHandler } from "express";
import { pinoHttp } from "pino-http";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { env } from "./config/env";
import { apiLimiter } from "./middleware/rateLimit.middleware";
import { AppError } from "./errors/AppError";
import { authRouter } from "./modules/auth/auth.routes";
import { watchActivity } from "./modules/activity/activity.watch";
import { staffRouter } from "./modules/stores/staff.routes";
import { storeRouter } from "./modules/stores/store.routes";
import { themeRouter } from "./modules/themes/theme.routes";
import { productRouter } from "./modules/products/product.routes";
import { uploadsRouter } from "./modules/uploads/uploads.routes";
import { meRouter } from "./modules/users/me.routes";
import { cartRouter } from "./modules/cart/cart.routes";
import { checkoutRouter } from "./modules/checkout/checkout.routes";
import { orderRouter } from "./modules/orders/order.routes";
import { catalogRouter } from "./modules/catalog/catalog.routes";
import { collectionRouter } from "./modules/collections/collection.routes";
import { locationRouter, stockRouter } from "./modules/inventory/stock.routes";
import { draftRouter } from "./modules/drafts/draft.routes";
import { returnRouter } from "./modules/returns/return.routes";
import { customerRouter } from "./modules/customers/customer.routes";
import { storeSearchRouter } from "./modules/search/storeSearch.routes";
import { trackingRouter } from "./modules/tracking/tracking.routes";
import { shippingRouter } from "./modules/shipping/shipping.routes";
import { posRouter } from "./modules/pos/pos.routes";
import { siteRouter } from "./modules/site/site.routes";
import { campaignRouter } from "./modules/campaigns/campaign.routes";
import { discountRouter } from "./modules/discounts/discount.routes";
import { analyticsRouter } from "./modules/analytics/analytics.routes";
import { merchantReviewsRouter } from "./modules/reviews/review.routes";
import { aiRouter } from "./modules/ai/ai.routes";
import { assistantRouter } from "./modules/assistant/assistant.routes";
import { cartRecoveryRouter } from "./modules/cart-recovery/cartRecovery.routes";
import { unsubscribeRouter } from "./modules/cart-recovery/unsubscribe.routes";
import { seoRouter } from "./modules/seo/seo.routes";
import { insightsRouter } from "./modules/insights/insights.routes";
import { todoRouter } from "./modules/todo/todo.routes";
import { billingRouter, plansRouter } from "./modules/billing/billing.routes";
import { platformRouter } from "./modules/platform/platform.routes";
import { planPaymentsAdminRouter, planPaymentsRouter } from "./modules/planPayments/planPayments.routes";
import { advisorRouter } from "./modules/advisor/advisor.routes";
import { paymentsRouter } from "./modules/payments/payments.routes";
import { demoRouter } from "./modules/demo/demo.routes";
import { feedbackAdminRouter, feedbackRouter } from "./modules/feedback/feedback.routes";
import { clientErrorsRouter } from "./modules/clientErrors/clientErrors.routes";
import { directoryRouter } from "./modules/stores/directory.routes";
import { ideasRouter } from "./modules/ideas/ideas.routes";
import { voiceRouter } from "./modules/voice/voice.routes";
import { storeTrendsRouter } from "./modules/trends/trends.routes";
import { storeScoutRouter } from "./modules/scout/scout.routes";
import { stripeWebhookController } from "./modules/webhooks/webhook.controller";
import { filesRouter } from "./modules/files/files.routes";
import { categoryRouter } from "./modules/categories/category.routes";
import { logger, loggablePath, tenantIdFromPath } from "./lib/logger";
import { reportError } from "./lib/errorTracking";
import { metricsAllowed, metricsText, recordHttpMetrics } from "./lib/metrics";
import { registerQueueMetrics } from "./lib/queueMetrics";
import { isDraining, readiness } from "./lib/lifecycle";
import { requestTimeout } from "./middleware/timeout.middleware";
import { httpsOnly } from "./middleware/httpsOnly.middleware";
import { edgeProxy } from "./middleware/edgeProxy.middleware";
import { emailStatus } from "./lib/email";

export const app = express();


// Behind a reverse proxy, req.ip would be the proxy's; this makes rate limits see each visitor.
if (env.trustProxy > 0) app.set("trust proxy", env.trustProxy);
// Requests the web host forwarded (it proves it with EDGE_PROXY_SECRET) carry the visitor in X-Real-IP.
app.use(edgeProxy(env.edgeProxySecret));

// Request counts and timings for /metrics (lib/metrics.ts), and the queue backlog read when scraped.
app.use(recordHttpMetrics);
registerQueueMetrics();

// HTTPS only, when FORCE_HTTPS=true (off by default: the proxy in front usually redirects already).
app.use(httpsOnly);

// Standard security headers (also removes X-Powered-By). Uploaded images are loaded by the
// storefront from another origin in production, so allow cross-origin embedding.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

app.use(cors({ origin: env.corsOrigins, credentials: true }));

// One structured line per request, with an id that is also sent back as X-Request-Id: a merchant
// who reports a problem can quote it, and it finds the exact line in Log Analytics. An id sent in by
// a trusted caller (the ingress, another service) is kept so one request can be followed across
// services. The path is logged without its query string, which can hold a signed file link.
app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers["x-request-id"];
      const id = typeof incoming === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(incoming) ? incoming : randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, path: loggablePath(String(req.url)) }),
      res: (res) => ({ status: res.statusCode }),
    },
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : "info"),
    // Which store a request was about, so one store's traffic and errors can be found in the logs.
    // Read from the address (/api/v1/stores/<id>/...), only when it has the shape of a store id.
    customProps: (req) => ({ tenantId: tenantIdFromPath(String(req.url)) }),
    autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/ready" },
  })
);
app.use(requestTimeout);

// Registered before express.json(): Stripe signs the exact bytes it sends, so this route
// needs the raw body. Server-to-server, so CORS does not apply to it.
app.post("/api/v1/webhooks/stripe", express.raw({ type: "application/json", limit: env.requestBodyLimit }), stripeWebhookController);

// Request bodies are capped (REQUEST_BODY_LIMIT, 100 KB by default): a larger one gets a 413.
// File uploads have their own limit (5 MB, middleware/upload.middleware.ts).
app.use(express.json({ limit: env.requestBodyLimit }));
app.use(cookieParser());

// Public files (product images) on the local driver. Only the public area is ever served here:
// receipts and voice notes live in a separate folder and go through /api/v1/files with a signed
// link (lib/storage.ts). On Azure, images are served by Blob Storage itself and this stays empty.
// `nosniff` comes from helmet above, and the CSP stops any file being run as a page.
app.use(
  "/uploads",
  express.static(env.uploadsDir, {
    dotfiles: "deny",
    index: false,
    setHeaders: (res) => res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox"),
  })
);

// Liveness and readiness (lib/lifecycle.ts explains why they are two different questions).
app.get("/health", (_req, res) => res.status(200).json({ status: isDraining() ? "draining" : "ok" }));
// Prometheus-format metrics. Not under /api, so the web container never exposes it; in production
// only a scraper with METRICS_TOKEN gets an answer (lib/metrics.ts).
app.get("/metrics", async (req, res) => {
  if (!metricsAllowed(req.headers.authorization, env.isProduction)) return res.status(404).type("text/plain").send("Not found");
  const { contentType, body } = await metricsText();
  res.type(contentType).send(body);
});
app.get("/ready", async (_req, res) => {
  const result = await readiness();
  if (res.headersSent) return; // the request timeout answered 503 first
  res.status(result.ready ? 200 : 503).json({ status: result.ready ? "ready" : isDraining() ? "draining" : "not ready", checks: result.checks });
});

const v1 = express.Router();
v1.use(apiLimiter);
v1.use("/auth", authRouter);
v1.use("/client-errors", clientErrorsRouter);
v1.use("/users/me", meRouter);
// Before the shop's routers: it hears about every change made through them.
v1.use("/stores/:storeId", watchActivity);
v1.use("/stores/:storeId/staff", staffRouter);
v1.use("/stores/:storeId/products", productRouter);
v1.use("/stores/:storeId/catalog", catalogRouter);
v1.use("/stores/:storeId/collections", collectionRouter);
v1.use("/stores/:storeId/stock", stockRouter);
v1.use("/stores/:storeId/locations", locationRouter);
v1.use("/stores/:storeId/categories", categoryRouter);
v1.use("/stores/:storeId/uploads", uploadsRouter);
v1.use("/stores/:storeId/cart", cartRouter);
v1.use("/stores/:storeId/checkout", checkoutRouter);
v1.use("/stores/:storeId/orders", orderRouter);
v1.use("/stores/:storeId/draft-orders", draftRouter);
v1.use("/stores/:storeId/returns", returnRouter);
v1.use("/stores/:storeId/customers", customerRouter);
v1.use("/stores/:storeId/search", storeSearchRouter);
v1.use("/stores/:storeId/shipping-zones", shippingRouter);
v1.use("/stores/:storeId/pos", posRouter);
v1.use("/stores/:storeId/discount-codes", discountRouter);
v1.use("/stores/:storeId/campaigns", campaignRouter);
v1.use("/stores/:storeId/analytics", analyticsRouter);
v1.use("/stores/:storeId/reviews", merchantReviewsRouter);
v1.use("/stores/:storeId/ai-usage", aiRouter);
v1.use("/stores/:storeId/assistant", assistantRouter);
v1.use("/stores/:storeId/cart-recovery", cartRecoveryRouter);
v1.use("/stores/:storeId/insights", insightsRouter);
v1.use("/stores/:storeId/to-do", todoRouter);
v1.use("/stores/:storeId/billing", billingRouter);
v1.use("/stores/:storeId/advisor", advisorRouter);
v1.use("/stores/:storeId/trends", storeTrendsRouter);
v1.use("/stores/:storeId/product-scout", storeScoutRouter);
v1.use("/stores/:storeId/payments", paymentsRouter);
v1.use("/stores/:storeId/voice-notes", voiceRouter);
v1.use("/stores/:storeId/product-ideas", ideasRouter);
v1.use("/stores/:storeId/theme", themeRouter);
v1.use("/stores/:storeId/site", siteRouter);
v1.use("/stores/:storeId/plan-payments", planPaymentsRouter);
// Public shop directory (Issue 2). Before the /stores/:storeId router, so "/" and "/categories"
// are not read as a store id.
v1.use("/stores", directoryRouter);
v1.use("/stores/:storeId", storeRouter);
// The landing page's trending suggestions demo (public; budget enforced in demo.service.ts).
v1.use("/demo", demoRouter);
v1.use("/plans", plansRouter);
// What the web app needs to know about this deployment. Public, and holds nothing sensitive.
// emailSetUp lets the platform admin's "forgot password" page say honestly when no email can be sent.
v1.get("/site", (_req, res) => res.json({ uploadsDemoOnly: env.storage.demoOnly, emailSetUp: emailStatus().configured }));
v1.use("/files", filesRouter);
// Plan payments: the approvers' queue and decisions (Pro plan payments, 2026-11).
v1.use("/platform/plan-requests", planPaymentsAdminRouter);
// Send feedback (2026-12): anyone may send; only platform admins read it. Before /platform.
v1.use("/feedback", feedbackRouter);
v1.use("/platform/feedback", feedbackAdminRouter);
v1.use("/platform", platformRouter);
v1.use("/unsubscribe", unsubscribeRouter);
v1.use("/seo", seoRouter);
// The public order tracking page: the secret in the link is the only key.
v1.use("/track", trackingRouter);
app.use("/api/v1", v1);

app.use((req, res) => {
  res.status(404).type("application/problem+json").json({
    type: "https://zyro.dev/errors/not-found",
    title: "Route not found",
    status: 404,
    detail: `No route for ${req.method} ${req.path}`,
  });
});

// Must be declared with 4 params for Express to treat it as an error handler.
const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  // The request already had its answer (it timed out, say, and the handler finished late). Nothing
  // more can be sent; Express's own handler closes the connection.
  if (res.headersSent) {
    req.log.warn({ err: { message: (err as Error).message } }, "error after the response was sent");
    return next(err);
  }
  if (err instanceof AppError) {
    res.status(err.status).type("application/problem+json").json(err.toProblem());
    return;
  }

  // Client mistakes raised by Express itself (malformed JSON, body too large) are the
  // caller's error, not a server fault, so answer 4xx instead of 500.
  const status = (err as { status?: number }).status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    const tooLarge = status === 413;
    res.status(status).type("application/problem+json").json({
      type: tooLarge ? "https://zyro.dev/errors/payload-too-large" : "https://zyro.dev/errors/validation-failed",
      title: tooLarge ? "Request body is too large" : "Request could not be read",
      status,
      detail: tooLarge ? undefined : "The request body is not valid JSON",
    });
    return;
  }

  req.log.error({ err }, "unhandled error");
  reportError(err, { where: "request", requestId: String(req.id), tenantId: tenantIdFromPath(req.originalUrl), method: req.method, path: loggablePath(req.originalUrl) });
  res.status(500).type("application/problem+json").json({
    type: "https://zyro.dev/errors/internal",
    title: "Internal server error",
    status: 500,
    // Something to quote to support; it finds this exact failure in the logs.
    requestId: req.id,
  });
};
app.use(errorHandler);
