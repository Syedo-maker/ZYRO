import { z } from "zod";

/**
 * What a person reads when their input is refused: whole sentences such as "Password must be at least
 * 8 characters". A rule's own message is shown as it is; the general ones below continue the field's name.
 */
type Issue = { path: PropertyKey[]; message: string };

const TYPES: Record<string, string> = { string: "text", number: "a number", int: "a whole number", boolean: "true or false", array: "a list", object: "a group of fields" };

z.config({
  customError: (issue) => {
    switch (issue.code) {
      case "invalid_type":
        return issue.input === undefined || issue.input === null ? "is required" : `must be ${TYPES[issue.expected] ?? issue.expected}`;
      case "too_small":
        if (issue.origin === "string") return issue.minimum === 1 ? "is required" : `must be at least ${issue.minimum} characters`;
        if (issue.origin === "array") return `must have at least ${issue.minimum}`;
        return issue.inclusive ? `must be ${issue.minimum} or more` : `must be more than ${issue.minimum}`;
      case "too_big":
        if (issue.origin === "string") return `must be at most ${issue.maximum} characters`;
        if (issue.origin === "array") return `must have at most ${issue.maximum}`;
        return issue.inclusive ? `must be ${issue.maximum} or less` : `must be less than ${issue.maximum}`;
      case "not_multiple_of":
        return issue.divisor === 0.01 ? "must have at most 2 decimals" : `must be a multiple of ${issue.divisor}`;
      case "invalid_format":
        return issue.format === "email" ? "must be a real email address" : issue.format === "url" ? "must be a full web address" : "is not in the right format";
      case "invalid_value":
        return `must be one of: ${issue.values.map(String).join(", ")}`;
      case "unrecognized_keys":
        return `must not have: ${issue.keys.join(", ")}`;
      default:
        return undefined; // zod's own words
    }
  },
});

const NAMES: Record<string, string> = { storeName: "Shop name", storeSlug: "Shop link", sku: "SKU", actualPrice: "Price" };

function nameOf(path: PropertyKey[]): string {
  const key = path.filter((p) => typeof p === "string").at(-1);
  if (!key) return "The request";
  const words = key.replace(/([A-Z])/g, " $1").toLowerCase();
  return NAMES[key] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

export function problemText(error: { issues: Issue[] }): string {
  const lines = error.issues.map((i) => (/^(is|must) /.test(i.message) ? `${nameOf(i.path)} ${i.message}` : i.message));
  return [...new Set(lines)].join("; ");
}
