import request from "supertest";
import { app } from "../../src/app";
import { logger } from "../../src/lib/logger";
import { withoutPersonalData } from "../../src/modules/clientErrors/clientErrors.routes";

const report = { message: "TypeError: x is undefined", stack: "at a.js:1", page: "/store/:storeId/cart", appVersion: "1.0.0" };

test("a page that broke is logged, without email addresses or phone numbers", async () => {
  const warn = jest.spyOn(logger, "warn").mockImplementation(() => undefined);
  const res = await request(app).post("/api/v1/client-errors").send({ ...report, message: "No order for sam@shop.com, 0300 1234567" });
  expect(res.status).toBe(204);
  const [fields] = warn.mock.calls.at(-1) as unknown as [{ err: Error; page: string }];
  expect(fields.err.message).toBe("No order for [email], [number]");
  expect(fields.page).toBe("/store/:storeId/cart");
  warn.mockRestore();
});

test("anything else is refused", async () => {
  for (const bad of [{ ...report, page: "/reset?token=abc" }, { ...report, message: "" }, { ...report, email: "x" }]) {
    expect((await request(app).post("/api/v1/client-errors").send(bad)).status).toBe(400);
  }
});

test("line numbers and versions stay readable", () => {
  expect(withoutPersonalData("at index-a1b2.js:1:20345 v1.0.0")).toBe("at index-a1b2.js:1:20345 v1.0.0");
});
