import { createHash } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../../config/env";

/**
 * The short-lived ticket between a platform admin's correct password and their two-step code
 * (2026-12). It proves only "the password was right, a code is still needed", for 5 minutes. It is
 * signed with a key derived from JWT_ACCESS_SECRET but different from it, so it can never pass as an
 * access token, and an access token can never pass as one of these.
 */
const PURPOSE = "admin-two-factor";
export const CHALLENGE_SECONDS = 5 * 60;

const signingKey = () => createHash("sha256").update(`zyro:${PURPOSE}:${env.jwt.accessSecret}`).digest();

export const twoFactorChallenge = {
  sign: (userId: string): string => jwt.sign({ sub: userId, purpose: PURPOSE }, signingKey(), { expiresIn: CHALLENGE_SECONDS, audience: PURPOSE }),

  /** The user id, or null for anything expired, altered or not a challenge. */
  verify(token: string): string | null {
    try {
      const payload = jwt.verify(token, signingKey(), { audience: PURPOSE }) as { sub?: string; purpose?: string };
      return payload.purpose === PURPOSE && typeof payload.sub === "string" ? payload.sub : null;
    } catch {
      return null;
    }
  },
};
