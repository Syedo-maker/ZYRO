import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Request, RequestHandler, Response } from "express";
import type { z } from "zod";
import { Errors } from "../errors/AppError";
import { problemText } from "./problems";

/** Checks a body or query against its schema; a mistake is the caller's 400. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw Errors.validation(problemText(parsed.error));
  }
  return parsed.data;
}

/** Answers with what the handler returns, and hands a failure to the error middleware. */
export const answer =
  (handler: (req: Request, res: Response) => Promise<unknown>, status = 200): RequestHandler =>
  async (req, res, next) => {
    try {
      const body = await handler(req, res);
      if (res.headersSent) return;
      if (body === undefined) res.status(204).send();
      else res.status(status).json(body);
    } catch (err) {
      next(err);
    }
  };

/** Sends a CSV as a file named after what is in it and today's date. */
export function sendCsv(res: Response, name: string, csv: string) {
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.type("text/csv").send(csv);
}

/** Sends JSON as a file, piece by piece, so that a large shop's data is never all in memory at once. */
export async function sendJsonFile(res: Response, name: string, pieces: AsyncIterable<string>) {
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${new Date().toISOString().slice(0, 10)}.json"`);
  res.type("application/json");
  await pipeline(Readable.from(pieces), res);
}
