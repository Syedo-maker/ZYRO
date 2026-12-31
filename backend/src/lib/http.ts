import type { Request, RequestHandler, Response } from "express";
import type { ZodTypeAny, z } from "zod";
import { Errors } from "../errors/AppError";

/** Checks a body or query against its schema; a mistake is the caller's 400. */
export function parse<S extends ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw Errors.validation(parsed.error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join("; "));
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
