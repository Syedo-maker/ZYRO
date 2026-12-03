/**
 * The visitor's address behind two possible paths (middleware/edgeProxy.middleware.ts): straight
 * at the API (TRUST_PROXY proxies), or forwarded by the web host with the shared secret, which also
 * sends the visitor in X-Real-IP. Nobody may choose their own address on either path, and the
 * secret header never goes further.
 */
import express from "express";
import request from "supertest";
import { EDGE_PROXY_HEADER, edgeProxy } from "../../src/middleware/edgeProxy.middleware";

const SECRET = "a-test-secret-that-is-long-enough-123456";

/** An app laid out like the live one: two proxies in front on the direct path. */
function appWith(secret: string) {
  const app = express();
  app.set("trust proxy", 2);
  app.use(edgeProxy(secret));
  app.get("/", (req, res) => res.json({ ip: req.ip, header: req.headers[EDGE_PROXY_HEADER] ?? null }));
  return app;
}

// What X-Forwarded-For holds when the request reaches the API. The connection itself (the nearest
// proxy) is the test client, 127.0.0.1.
const direct = (visitor: string, ...typed: string[]) => [...typed, visitor, "10.0.0.2"].join(", ");
// Forwarded by the web host: its list can hold what the visitor typed, in the visitor's place.
const forwarded = (...entries: string[]) => [...entries, "76.76.21.9", "10.0.0.2"].join(", ");

describe("edgeProxy", () => {
  it("reads the visitor two proxies back on the direct path, whatever the visitor types", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", direct("198.51.100.7", "203.0.113.1", "203.0.113.2"));
    expect(res.body.ip).toBe("198.51.100.7");
  });

  it("uses X-Real-IP when the web host's secret is sent, whatever the forwarded list holds", async () => {
    const res = await request(appWith(SECRET))
      .get("/")
      .set("X-Forwarded-For", forwarded("203.0.113.66", "13.228.1.1"))
      .set("X-Real-IP", "198.51.100.7")
      .set(EDGE_PROXY_HEADER, SECRET);
    expect(res.body).toEqual({ ip: "198.51.100.7", header: null });
  });

  it("without the secret, X-Real-IP is ignored and a forwarded request counts the web host's server, as before", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", forwarded("198.51.100.7")).set("X-Real-IP", "203.0.113.5");
    expect(res.body.ip).toBe("76.76.21.9");
  });

  it("a wrong secret changes nothing, so typing an address and a guess does not work", async () => {
    const res = await request(appWith(SECRET))
      .get("/")
      .set("X-Forwarded-For", direct("198.51.100.7", "203.0.113.9"))
      .set("X-Real-IP", "203.0.113.9")
      .set(EDGE_PROXY_HEADER, "a-guess-of-the-right-length-0000000000000");
    expect(res.body).toEqual({ ip: "198.51.100.7", header: null });
  });

  it("with the secret but no usable X-Real-IP, the address stays as Express read it", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", direct("198.51.100.7")).set("X-Real-IP", "not-an-address").set(EDGE_PROXY_HEADER, SECRET);
    expect(res.body.ip).toBe("198.51.100.7");
  });

  it("does nothing when no secret is configured, and still removes the header", async () => {
    const res = await request(appWith("")).get("/").set("X-Forwarded-For", forwarded("198.51.100.7")).set("X-Real-IP", "198.51.100.7").set(EDGE_PROXY_HEADER, "");
    expect(res.body).toEqual({ ip: "76.76.21.9", header: null });
  });
});
