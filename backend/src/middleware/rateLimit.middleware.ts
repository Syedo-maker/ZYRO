import { createHmac } from "node:crypto";
import type { Request, RequestHandler } from "express";
import { ipKeyGenerator, rateLimit, type Options } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { env } from "../config/env";
import { getRedis } from "../lib/redis";
import { Errors } from "../errors/AppError";

const passThrough: RequestHandler = (_req, _res, next) => next();

/**
 * Builds one limiter. Counters live in Redis (shared across servers, survive restarts). If
 * Redis is unreachable the limiter lets the request through rather than taking logins down,
 * and the failure is logged.
 */
function limiter(name: string, windowMs: number, max: number, extra: Partial<Options> = {}): RequestHandler {
  if (!env.rateLimit.enabled) return passThrough;
  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    passOnStoreError: true,
    store: new RedisStore({
      prefix: `${env.rateLimit.prefix}${name}:`,
      sendCommand: (command: string, ...args: string[]) =>
        getRedis().call(command, ...args) as Promise<never>,
    }),
    handler: (req, res, next) => {
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
      const retryAfter = resetTime ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000)) : Math.ceil(windowMs / 1000);
      res.setHeader("Retry-After", String(retryAfter));
      next(Errors.tooManyRequests(retryAfter));
    },
    ...extra,
  });
}

const windowMs = env.rateLimit.windowMinutes * 60 * 1000;
const clientIp = (req: Request) => ipKeyGenerator(req.ip ?? "unknown");

/** Everything under /api/v1, per IP: a broad backstop against scraping and floods. */
export const apiLimiter = limiter("api", 60 * 1000, env.rateLimit.apiMax, { keyGenerator: clientIp });

/**
 * Failed logins only (a success does not count), per email and IP: five wrong passwords
 * for one account from one address blocks further attempts for the window. Keyed on both
 * so an attacker cannot lock a victim out from a different address.
 */
export const loginAccountLimiter = limiter("login-account", windowMs, env.rateLimit.loginMax, {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${clientIp(req)}|${String(req.body?.email ?? "").trim().toLowerCase()}`,
});

/**
 * Failed logins per email from any address (2026-12): after RATE_LIMIT_LOGIN_EMAIL_MAX (10) in the
 * window, that email is locked until the window ends. The same rule for every email, registered or
 * not, so the answer never tells which emails exist or which are admins. Keyed on a hash of the email.
 */
export const loginEmailLimiter = limiter("login-email", windowMs, env.rateLimit.loginEmailMax, {
  skipSuccessfulRequests: true,
  keyGenerator: (req) =>
    createHmac("sha256", env.jwt.accessSecret)
      .update(`login-email|${String(req.body?.email ?? "").trim().toLowerCase()}`)
      .digest("hex")
      .slice(0, 32),
});

/** Failed logins per IP across all emails: stops one address trying many accounts. */
export const loginIpLimiter = limiter("login-ip", windowMs, env.rateLimit.loginIpMax, {
  skipSuccessfulRequests: true,
  keyGenerator: clientIp,
});

/**
 * "Forgot password" (B1): per IP per window, and per email per hour whatever the address, so nobody can
 * flood one inbox with reset emails or use the form to send mail in bulk. Counted whether or not the
 * email is registered, so the limit itself reveals nothing.
 */
export const forgotIpLimiter = limiter("forgot-ip", windowMs, env.rateLimit.forgotIpMax, { keyGenerator: clientIp });
export const forgotEmailLimiter = limiter("forgot-email", 60 * 60 * 1000, env.rateLimit.forgotEmailMax, {
  keyGenerator: (req) => `e:${String(req.body?.email ?? "").trim().toLowerCase()}`,
});
/** Resets tried with a link, per IP per window. The tokens cannot be guessed; this keeps anyone from trying. */
export const resetLimiter = limiter("reset", windowMs, env.rateLimit.resetMax, { keyGenerator: clientIp });

/** "Confirm your email" messages per account per hour, so nobody can fill an inbox with them. */
export const confirmEmailLimiter = limiter("confirm-email", 60 * 60 * 1000, env.rateLimit.confirmEmailMax, { keyGenerator: (req) => `u:${req.userId}` });

/** Staff invitations per shop per hour: they go to addresses the owner types. */
export const staffInviteLimiter = limiter("staff-invite", 60 * 60 * 1000, env.rateLimit.staffInviteMax, { keyGenerator: (req) => `s:${req.params.storeId}` });

/** Everything a shop or a person has, as a file: heavy to make. Per account per hour. */
export const dataExportLimiter = limiter("data-export", 60 * 60 * 1000, 10, { keyGenerator: (req) => `u:${req.userId}` });

/** "Send me a test" of an email to customers, per shop per hour. */
export const campaignTestLimiter = limiter("campaign-test", 60 * 60 * 1000, env.rateLimit.campaignTestMax, { keyGenerator: (req) => `s:${req.params.storeId}` });

/** Wrong passwords typed on "Your account" (to change the email or the password), per account per window. */
export const accountPasswordLimiter = limiter("account-password", windowMs, env.rateLimit.loginEmailMax, {
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `u:${req.userId}`,
});

/** Registrations per IP per hour: slows bulk account creation. */
export const registerLimiter = limiter("register", 60 * 60 * 1000, env.rateLimit.registerMax, { keyGenerator: clientIp });

/** Silent login restore, called once per page load. */
export const refreshLimiter = limiter("refresh", windowMs, env.rateLimit.refreshMax, { keyGenerator: clientIp });

/**
 * Wrong discount codes only (an accepted code does not count), per IP: a person who fat-fingers
 * a code is never blocked, but someone guessing codes one after another is. Requests that carry
 * no code (a normal checkout) are not counted.
 */
export const discountAttemptLimiter = limiter("discount", windowMs, env.rateLimit.discountMax, {
  skipSuccessfulRequests: true,
  skip: (req) => !req.body?.code && !req.body?.discountCode,
  keyGenerator: clientIp,
});

/** Review writes per signed-in person per hour (keyed on the account, so switching address does not help); slows review spam. */
export const reviewWriteLimiter = limiter("review", 60 * 60 * 1000, env.rateLimit.reviewMax, {
  keyGenerator: (req) => (req.userId ? `u:${req.userId}` : clientIp(req)),
});

/** Chat messages per shopper per minute (keyed on the same identity as their cart: signed-in
 *  user or guest session id), not per IP: a shared address (a store, a campus) should not
 *  throttle one shopper's chat because of another's. Each message also costs AI quota, but
 *  that is monthly and store-wide; this stops one person hammering the endpoint quickly. */
export const chatMessageLimiter = limiter("chat", 60 * 1000, env.rateLimit.chatMax, {
  keyGenerator: (req) => (req.cartOwner ? `${req.cartOwner.kind}:${req.cartOwner.id}` : clientIp(req)),
});

/** Chat messages per address per minute, set well above one shopper's limit so a shared address
 *  still works. A guest session id is whatever the caller sends, so a new one per message escaped
 *  the per-shopper limit and could spend the store's whole chat allowance (audit 2026-11). */
export const chatIpLimiter = limiter("chat-ip", 60 * 1000, env.rateLimit.chatIpMax, { keyGenerator: clientIp });

/** Payment-failure help per address per hour. Public, and an unrecognised failure is explained by
 *  the platform-paid AI, which had no limit of its own (audit 2026-11). */
export const paymentHelpLimiter = limiter("payment-help", 60 * 60 * 1000, env.rateLimit.helpMax, { keyGenerator: clientIp });

/** Theme Studio design assistant (Store Themes): per person per minute, so one tab cannot hammer it. */
export const themeAiUserLimiter = limiter("theme-ai", 60 * 1000, env.rateLimit.themeAiMax, {
  keyGenerator: (req) => (req.userId ? `u:${req.userId}` : clientIp(req)),
});

/** Plan payments (Pro plan payments): proof uploads and submissions, per store per hour... */
export const planPaymentStoreLimiter = limiter("plan-payment-store", 60 * 60 * 1000, env.rateLimit.planPaymentMax, {
  keyGenerator: (req) => `s:${req.params.storeId}`,
});
/** ...and per person per hour, so one owner with many stores cannot multiply it. */
export const planPaymentUserLimiter = limiter("plan-payment-user", 60 * 60 * 1000, env.rateLimit.planPaymentMax, {
  keyGenerator: (req) => (req.userId ? `u:${req.userId}` : clientIp(req)),
});

/** And per store per hour, across everyone who can reach it: each request also costs AI quota. */
export const themeAiStoreLimiter = limiter("theme-ai-store", 60 * 60 * 1000, env.rateLimit.themeAiStoreMax, {
  keyGenerator: (req) => `s:${req.params.storeId}`,
});

/**
 * "Send feedback" (2026-12): no raw address is kept, not even in the rate-limit counter. The counter's
 * key is a keyed hash of the address and the current UTC day, so it cannot be read back or matched
 * across days, and it disappears with its one-hour window.
 */
const hashedAddress = (req: Request) =>
  createHmac("sha256", env.jwt.accessSecret)
    .update(`feedback|${new Date().toISOString().slice(0, 10)}|${ipKeyGenerator(req.ip ?? "unknown")}`)
    .digest("hex")
    .slice(0, 32);

/** Reports of a page that broke, per address per hour: anyone can send one. */
export const clientErrorLimiter = limiter("client-error", 60 * 60 * 1000, env.rateLimit.clientErrorMax, { keyGenerator: hashedAddress });

/** Feedback per address per hour. */
export const feedbackIpLimiter = limiter("feedback-ip", 60 * 60 * 1000, env.rateLimit.feedbackIpMax, { keyGenerator: hashedAddress });
/** Feedback per signed-in account per day (anonymous senders are covered by the address limit). */
export const feedbackUserLimiter = limiter("feedback-user", 24 * 60 * 60 * 1000, env.rateLimit.feedbackUserMax, {
  keyGenerator: (req) => `u:${req.userId}`,
  skip: (req) => !req.userId,
});
