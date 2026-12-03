import { RequestHandler } from "express";
import { accessToken } from "../lib/jwt";

/**
 * Sets req.userId when a valid bearer token is sent, and lets the request through either way. For
 * routes anyone may use where a signed-in person is still worth knowing (Send feedback). A missing,
 * expired or bad token simply means "not signed in", never an error.
 */
export const optionalAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      req.userId = accessToken.verify(header.slice("Bearer ".length)).sub;
    } catch {
      req.userId = undefined;
    }
  }
  next();
};
