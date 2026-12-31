/**
 * CSV for downloads. Much of the text in them comes from anyone on the internet, so a cell that a
 * spreadsheet would run as a formula (one starting with =, +, -, @, |, % or a tab or carriage return,
 * also after leading spaces) gets a ' in front and is shown as text. Cells with a comma, a quote or a
 * line break are quoted, with quotes doubled.
 */
const RISKY_START = /^[\s\u0000-\u001F]*[=+\-@|%]|^[\t\r]/;

export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  // A number cannot be a formula, and must stay one (-5, a refund) so a spreadsheet can add it up.
  if (typeof value !== "number" && RISKY_START.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  // The byte order mark lets spreadsheet programs read the file as UTF-8 (Urdu text, emoji).
  return "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/**
 * Reads a CSV into rows of cells: quoted cells may hold commas, quotes and line breaks. The separator is
 * a comma or, as spreadsheets save it where a comma is the decimal mark, a semicolon. The ' that csvCell
 * puts before a risky cell is taken off again, so a file this app wrote reads back as it was.
 */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\uFEFF/, "");
  const head = src.slice(0, src.search(/\r?\n|$/));
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cur = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endCell = () => {
    const value = cur.trim();
    cells.push(value.startsWith("'") && RISKY_START.test(value.slice(1)) ? value.slice(1) : value);
    cur = "";
  };
  const endRow = () => {
    endCell();
    if (cells.some((c) => c !== "")) rows.push({ line: start, cells });
    cells = [];
    start = line;
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\n") line++;
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (src[i + 1] === '"') (cur += '"', i++);
      else quoted = false;
    } else if (ch === '"' && cur.trim() === "") (quoted = true, cur = "");
    else if (ch === sep) endCell();
    else if (ch === "\n") endRow();
    else if (ch !== "\r") cur += ch;
  }
  endRow();
  return rows;
}
