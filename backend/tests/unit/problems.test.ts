import { z } from "zod";
import { problemText } from "../../src/lib/problems";

const said = (schema: z.ZodType, value: unknown) => {
  const r = schema.safeParse(value);
  return r.success ? "" : problemText(r.error);
};

test("a refused input is told in sentences a person can act on", () => {
  expect(said(z.object({ password: z.string().min(8) }), { password: "short" })).toBe("Password must be at least 8 characters");
  expect(said(z.object({ email: z.string().email(), storeName: z.string().min(1) }), { email: "x", storeName: "" })).toBe("Email must be a real email address; Shop name is required");
  expect(said(z.object({ items: z.array(z.object({ quantity: z.number().int().min(1) })) }), { items: [{ quantity: 0 }] })).toBe("Quantity must be 1 or more");
  expect(said(z.object({ quantity: z.number().int() }), { quantity: 1.5 })).toBe("Quantity must be a whole number");
  expect(said(z.object({ price: z.number().multipleOf(0.01) }), { price: 1.234 })).toBe("Price must have at most 2 decimals");
  expect(said(z.object({ type: z.enum(["bug", "idea"]) }), { type: "x" })).toBe("Type must be one of: bug, idea");
  expect(said(z.object({}).strict(), { extra: 1 })).toBe("The request must not have: extra");
  expect(said(z.object({ price: z.number() }), null)).toBe("The request is required");
});

test("a rule's own words are shown as they are, once", () => {
  const own = z.string().regex(/^\d+$/, "Use digits only");
  expect(said(z.object({ a: own, b: own }), { a: "x", b: "y" })).toBe("Use digits only");
});
