import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { RequestHandler } from "express";

/** The header the web host (Vercel) sets on every request it forwards to the API. */
export const EDGE_PROXY_HEADER = "x-zyro-edge";

/** Where the web host puts the visitor's own address on a request it forwards. */
export const EDGE_VISITOR_HEADER = "x-real-ip";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Visitors reach the API two ways: through the web host's forwarding (the site's own /api address),
 * or straight at the API's address. TRUST_PROXY counts the proxies on the direct path, so nobody can
 * choose their own address there. On the forwarded path the X-Forwarded-For list cannot be counted:
 * a live test showed the web host keeps what the visitor typed into it, in the visitor's own place.
 * The web host also sends the visitor's address alone in X-Real-IP, and proves the request came
 * through it with a shared secret header; only then is that address used. Without the secret
 * nothing changes. The secret header is always removed, so it never reaches handlers or logs.
 */
export function edgeProxy(secret: string): RequestHandler {
  const expected = secret ? digest(secret) : undefined;
  return (req, _res, next) => {
    const sent = req.headers[EDGE_PROXY_HEADER];
    if (sent === undefined) return next();
    delete req.headers[EDGE_PROXY_HEADER];
    if (expected && typeof sent === "string" && timingSafeEqual(digest(sent), expected)) {
      const visitor = req.headers[EDGE_VISITOR_HEADER];
      if (typeof visitor === "string" && isIP(visitor.trim())) {
        Object.defineProperty(req, "ip", { value: visitor.trim(), configurable: true, enumerable: true });
      }
    }
    next();
  };
}
