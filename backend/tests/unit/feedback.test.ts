/**
 * Send feedback (2026-12): the CSV export's formula protection, and the rules for a message.
 */
import { csvCell, toCsv } from "../../src/modules/feedback/feedback.csv";
import { sendFeedbackSchema, updateFeedbackSchema } from "../../src/modules/feedback/feedback.validation";

describe("csvCell", () => {
  it("puts a ' in front of anything a spreadsheet would run as a formula", () => {
    for (const risky of ["=1+1", "+44 20", "-2", "@SUM(A1)", "|cmd", "%x", "\tTAB", "\r=x", "  =1+1", "\u0000=1"]) {
      const cell = csvCell(risky);
      const value = cell.startsWith('"') ? cell.slice(1, -1).replace(/""/g, '"') : cell;
      expect([risky, value.startsWith("'")]).toEqual([risky, true]);
    }
  });

  it("leaves ordinary text, numbers and dates as they are", () => {
    expect(csvCell("Great shop")).toBe("Great shop");
    expect(csvCell(5)).toBe("5");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(new Date("2026-12-03T10:00:00.000Z"))).toBe("2026-12-03T10:00:00.000Z");
    expect(csvCell("a-b = c")).toBe("a-b = c");
  });

  it("quotes commas, quotes and line breaks, doubling quotes", () => {
    expect(csvCell('He said "hi", then left')).toBe('"He said ""hi"", then left"');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
  });

  it("builds a UTF-8 file with a byte order mark and CRLF rows", () => {
    expect(toCsv(["A", "B"], [["x", "=y"]])).toBe("﻿A,B\r\nx,'=y\r\n");
  });
});

describe("sendFeedbackSchema", () => {
  const ok = { rating: 3, type: "bug", message: "The button does nothing", pagePath: "/", appVersion: "0.1.0" };

  it("accepts a valid message and tidies it", () => {
    const out = sendFeedbackSchema.parse({ ...ok, message: "  Hello there friend\u0007  ", contactEmail: " Me@Example.COM " });
    expect(out.message).toBe("Hello there friend");
    expect(out.contactEmail).toBe("me@example.com");
    expect(sendFeedbackSchema.parse({ ...ok, contactEmail: "" }).contactEmail).toBe("");
  });

  it("counts the length after trimming, between 10 and 1000 characters", () => {
    expect(sendFeedbackSchema.safeParse({ ...ok, message: "1234567890" }).success).toBe(true);
    expect(sendFeedbackSchema.safeParse({ ...ok, message: "   123456789   " }).success).toBe(false);
    expect(sendFeedbackSchema.safeParse({ ...ok, message: "x".repeat(1000) }).success).toBe(true);
    expect(sendFeedbackSchema.safeParse({ ...ok, message: "x".repeat(1001) }).success).toBe(false);
  });

  it("keeps the page to a path, never a full address or a query string", () => {
    for (const pagePath of ["/store/abc", "/admin/platform/feedback", "/"]) expect(sendFeedbackSchema.safeParse({ ...ok, pagePath }).success).toBe(true);
    for (const pagePath of ["store", "https://x.example.com/", "/reset?token=abc", "/a#b", "/a b", "/".padEnd(301, "a")]) {
      expect([pagePath, sendFeedbackSchema.safeParse({ ...ok, pagePath }).success]).toEqual([pagePath, false]);
    }
  });
});

describe("updateFeedbackSchema", () => {
  it("needs a status or a note, and nothing else", () => {
    expect(updateFeedbackSchema.safeParse({ status: "done" }).success).toBe(true);
    expect(updateFeedbackSchema.safeParse({ adminNote: null }).success).toBe(true);
    expect(updateFeedbackSchema.safeParse({}).success).toBe(false);
    expect(updateFeedbackSchema.safeParse({ status: "done", message: "edited" }).success).toBe(false);
  });
});
