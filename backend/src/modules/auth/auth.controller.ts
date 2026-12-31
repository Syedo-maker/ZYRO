import { RequestHandler } from "express";
import { authService } from "./auth.service";
import { staffInvite } from "../stores/staffInvite.service";
import {
  acceptInviteSchema,
  changeEmailSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  inviteTokenSchema,
  loginSchema,
  loginTwoFactorSchema,
  registerCustomerSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation";
import { originOf } from "../adminSecurity/securityAudit";
import { passwordResetService, RESET_REQUESTED_MESSAGE } from "./passwordReset.service";
import { sessionService } from "./session.service";
import { emailVerificationService } from "./emailVerification.service";
import { answer, parse } from "../../lib/http";
import { Errors } from "../../errors/AppError";
import { env } from "../../config/env";
import { problemText } from "../../lib/problems";

const REFRESH_COOKIE_NAME = "refreshToken";
const REFRESH_COOKIE_PATH = "/api/v1/auth";

// A cookie that may cross sites must be Secure, or browsers drop it. The same attributes are used to
// clear it, because a browser only replaces a cookie set with matching ones.
const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production" || env.cookieSameSite === "none",
  sameSite: env.cookieSameSite,
  path: REFRESH_COOKIE_PATH,
});

function setRefreshCookie(res: Parameters<RequestHandler>[1], token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...refreshCookieOptions(), expires: expiresAt });
}

export const authController = {
  readInvite: answer((req) => staffInvite.read(parse(inviteTokenSchema, req.query).token)),

  acceptInvite: answer((req) => staffInvite.accept(parse(acceptInviteSchema, req.body))),

  verifyEmail: answer((req) => emailVerificationService.confirm(parse(verifyEmailSchema, req.body).token)),

  resendVerification: answer((req) => emailVerificationService.resend(req.userId!, parse(resendVerificationSchema, req.body ?? {}).storeId), 202),

  /** The new address is used once its own link is. */
  changeEmail: answer((req) => {
    const { email, password, storeId } = parse(changeEmailSchema, req.body);
    return emailVerificationService.requestChange(req.userId!, email, password, storeId);
  }, 202),

  changePassword: answer((req) => {
    const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
    return passwordResetService.change(req.userId!, currentPassword, newPassword, req.cookies?.[REFRESH_COOKIE_NAME]);
  }),

  listSessions: answer((req) => sessionService.list(req.userId!, req.cookies?.[REFRESH_COOKIE_NAME])),

  logOutSession: answer((req) => sessionService.logOut(req.userId!, req.params.sessionId), 204),

  logOutOthers: answer((req) => sessionService.logOutOthers(req.userId!, req.cookies?.[REFRESH_COOKIE_NAME]), 204),

  /** B1: always 202 with the same message, registered email or not. */
  forgotPassword: (async (req, res, next) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));
    try {
      await passwordResetService.request(parsed.data.email, parsed.data.storeId, originOf(req));
      res.status(202).json({ message: RESET_REQUESTED_MESSAGE });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  resetPassword: (async (req, res, next) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));
    try {
      const { token, password, code, recoveryCode } = parsed.data;
      await passwordResetService.reset(token, password, { code, recoveryCode }, originOf(req));
      // A reset also ends this browser's session, if it had one: sign in again with the new password.
      res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
      res.status(200).json({ message: "Your password has been changed. Log in with the new one." });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  /** What the reset page must also ask for (a platform admin's code, the admin password rule). Never more than the link's holder may know. */
  resetRequirements: (async (req, res, next) => {
    const token = typeof req.query.token === "string" ? req.query.token : "";
    if (token.length < 20 || token.length > 200) return next(Errors.validation("token: a reset link token"));
    try {
      res.status(200).json(await passwordResetService.requirements(token));
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  register: (async (req, res, next) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));

    try {
      const session = await authService.register(parsed.data, originOf(req));
      setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
      res.status(201).json({ accessToken: session.accessToken, user: session.user });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  registerCustomer: (async (req, res, next) => {
    const parsed = registerCustomerSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));

    try {
      const session = await authService.registerCustomer(parsed.data, originOf(req));
      setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
      res.status(201).json({ accessToken: session.accessToken, user: session.user });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  login: (async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));

    try {
      const result = await authService.login(parsed.data, originOf(req));
      // Two-step login is on: no session yet, only the challenge for the second step.
      if ("twoFactorRequired" in result) return res.status(200).json(result);
      setRefreshCookie(res, result.refreshToken, result.refreshTokenExpiresAt);
      res.status(200).json({ accessToken: result.accessToken, user: result.user });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  /** The second step: the challenge and a code from the app, or a recovery code. */
  loginTwoFactor: (async (req, res, next) => {
    const parsed = loginTwoFactorSchema.safeParse(req.body);
    if (!parsed.success) return next(Errors.validation(problemText(parsed.error)));
    try {
      const { challenge, code, recoveryCode } = parsed.data;
      const session = await authService.completeTwoFactor(challenge, { code, recoveryCode }, originOf(req));
      setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
      res.status(200).json({ accessToken: session.accessToken, user: session.user });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  refresh: (async (req, res, next) => {
    const raw = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!raw) return next(Errors.unauthorized("No refresh token cookie present"));

    try {
      const session = await authService.refresh(raw, originOf(req));
      setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
      res.status(200).json({ accessToken: session.accessToken });
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,

  logout: (async (req, res, next) => {
    const raw = req.cookies?.[REFRESH_COOKIE_NAME];
    try {
      if (raw) await authService.logout(raw, originOf(req));
      res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }) satisfies RequestHandler,
};
