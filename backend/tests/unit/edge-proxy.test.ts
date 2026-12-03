/**
 * The visitor's address behind two possible paths (middleware/edgeProxy.middleware.ts): straight
 * at the API (TRUST_PROXY proxies), or forwarded by the web host with the shared secret (one more).
 * Nobody may choose their own address on either path, and the secret header never goes further.
 */
import express from "express";
import request from "supertest";
import { EDGE_PROXY_HEADER, edgeProxy, visitorBehind } from "../../src/middleware/edgeProxy.middleware";

const SECRET = "a-test-secret-that-is-long-enough-123456";

/** An app laid out like the live one: two proxies on the direct path, three when forwarded. */
function appWith(secret: string) {
  const app = express();
  app.set("trust proxy", 2);
  app.use(edgeProxy(secret, 3));
  app.get("/", (req, res) => res.json({ ip: req.ip, header: req.headers[EDGE_PROXY_HEADER] ?? null }));
  return app;
}

// What X-Forwarded-For holds when the request reaches the API. The connection itself (the nearest
// proxy) is the test client, 127.0.0.1.
const direct = (visitor: string, ...typed: string[]) => [...typed, visitor, "10.0.0.2"].join(", ");
const forwarded = (visitor: string, ...typed: string[]) => [...typed, visitor, "76.76.21.9", "10.0.0.2"].join(", ");

describe("edgeProxy", () => {
  it("reads the visitor two proxies back on the direct path, whatever the visitor types", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", direct("198.51.100.7", "203.0.113.1", "203.0.113.2"));
    expect(res.body.ip).toBe("198.51.100.7");
  });

  it("reads the visitor one proxy further back when the web host's secret is sent", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", forwarded("198.51.100.7")).set(EDGE_PROXY_HEADER, SECRET);
    expect(res.body).toEqual({ ip: "198.51.100.7", header: null });
  });

  it("without the secret, a forwarded request counts the web host's server, as before", async () => {
    const res = await request(appWith(SECRET)).get("/").set("X-Forwarded-For", forwarded("198.51.100.7"));
    expect(res.body.ip).toBe("76.76.21.9");
  });

  it("a wrong secret changes nothing, so typing an address and a guess does not work", async () => {
    const res = await request(appWith(SECRET))
      .get("/")
      .set("X-Forwarded-For", direct("198.51.100.7", "203.0.113.9"))
      .set(EDGE_PROXY_HEADER, "a-guess-of-the-right-length-0000000000000");
    expect(res.body).toEqual({ ip: "198.51.100.7", header: null });
  });

  it("does nothing when no secret is configured, and still removes the header", async () => {
    const res = await request(appWith("")).get("/").set("X-Forwarded-For", forwarded("198.51.100.7")).set(EDGE_PROXY_HEADER, "");
    expect(res.body).toEqual({ ip: "76.76.21.9", header: null });
  });
});

describe("visitorBehind", () => {
  const req = (xff: string | undefined, socket = "10.0.0.1") => ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, socket: { remoteAddress: socket } }) as never;

  it("counts back from the connection, like Express's numeric trust proxy", () => {
    expect(visitorBehind(req("1.1.1.1, 2.2.2.2, 3.3.3.3"), 0)).toBe("10.0.0.1");
    expect(visitorBehind(req("1.1.1.1, 2.2.2.2, 3.3.3.3"), 1)).toBe("3.3.3.3");
    expect(visitorBehind(req("1.1.1.1, 2.2.2.2, 3.3.3.3"), 3)).toBe("1.1.1.1");
  });

  it("takes the furthest address when the list is shorter than the count", () => {
    expect(visitorBehind(req("1.1.1.1"), 5)).toBe("1.1.1.1");
    expect(visitorBehind(req(undefined), 5)).toBe("10.0.0.1");
  });
});
