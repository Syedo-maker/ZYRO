/** Request logs name the store a request was about (lib/logger.ts), and only a real store id. */
import { loggablePath, tenantIdFromPath } from "../../src/lib/logger";

it.each([
  ["/api/v1/stores/cmw51a0nd0002tki88u5cibgk", "cmw51a0nd0002tki88u5cibgk"],
  ["/api/v1/stores/cmw51a0nd0002tki88u5cibgk/products?q=mug", "cmw51a0nd0002tki88u5cibgk"],
  ["/api/v1/stores/cmw51a0nd0002tki88u5cibgk/theme/draft", "cmw51a0nd0002tki88u5cibgk"],
])("%s names its store", (path, id) => {
  expect(tenantIdFromPath(path)).toBe(id);
});

it.each(["/api/v1/stores", "/api/v1/stores/categories", "/api/v1/plans", "/health", "/api/v1/stores/../etc/passwd"])("%s names no store", (path) => {
  expect(tenantIdFromPath(path)).toBeUndefined();
});

it("a logged path keeps no query string and no tracking token", () => {
  const token = "ab".repeat(32);
  expect(loggablePath(`/api/v1/track/${token}?x=1`)).toBe("/api/v1/track/:token");
  expect(loggablePath(`/api/v1/track/${token}/returns`)).toBe("/api/v1/track/:token/returns");
  expect(loggablePath("/api/v1/plans?a=b")).toBe("/api/v1/plans");
});
