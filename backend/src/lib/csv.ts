/**
 * CSV for downloads. Much of the text in them comes from anyone on the internet, so a cell that a
 * spreadsheet would run as a formula (one starting with =, +, -, @, |, % or a tab or carriage return,
 * also after leading spaces) gets a ' in front and is shown as text. Cells with a comma, a quote or a
 * line break are quoted, with quotes doubled.
 */
const RISKY_START = /^[\s\u0000-\u001F]*[=+\-@|%]|^[\t\r]/;

export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (RISKY_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // The byte order mark lets spreadsheet programs read the file as UTF-8 (Urdu text, emoji).
  return "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
