import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { RequestHandler } from "express";

/** The header the web host (Vercel) sets on every request it forwards to the API. */
export const EDGE_PROXY_HEADER = "x-zyro-edge";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Express's numeric "trust proxy" rule: skip `hops` addresses, counting back from the nearest one
 * (the connection itself, then X-Forwarded-For right to left). If the list is shorter, the
 * furthest address is the visitor.
 */
export function visitorBehind(req: Pick<IncomingMessage, "headers" | "socket">, hops: number): string | undefined {
  const forwarded = String(req.headers["x-forwarded-for"] ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean)
    .reverse();
  const chain = [req.socket.remoteAddress, ...forwarded].filter((address): address is string => Boolean(address));
  return chain[Math.min(hops, chain.length - 1)];
}

/**
 * Visitors reach the API two ways: through the web host's forwarding (the site's own /api address),
 * or straight at the API's address. TRUST_PROXY counts the proxies on the direct path, so nobody can
 * choose their own address there. The forwarded path has one more proxy, and without help every
 * visitor would be counted as the web host's server. The web host proves a request came through it
 * with a shared secret header; only then is the visitor read `hops` addresses back. Without the
 * secret nothing changes. The header is always removed, so it never reaches handlers or logs.
 */
export function edgeProxy(secret: string, hops: number): RequestHandler {
  const expected = secret ? digest(secret) : undefined;
  return (req, _res, next) => {
    const sent = req.headers[EDGE_PROXY_HEADER];
    if (sent === undefined) return next();
    delete req.headers[EDGE_PROXY_HEADER];
    if (expected && typeof sent === "string" && timingSafeEqual(digest(sent), expected)) {
      const visitor = visitorBehind(req, hops);
      if (visitor) Object.defineProperty(req, "ip", { value: visitor, configurable: true, enumerable: true });
    }
    next();
  };
}
