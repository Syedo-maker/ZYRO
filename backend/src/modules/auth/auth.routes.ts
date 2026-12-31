import { Router } from "express";
import { authController } from "./auth.controller";
import { requireKnownOrigin } from "../../middleware/knownOrigin.middleware";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import {
  accountPasswordLimiter,
  confirmEmailLimiter,
  forgotEmailLimiter,
  forgotIpLimiter,
  loginAccountLimiter,
  loginEmailLimiter,
  loginIpLimiter,
  refreshLimiter,
  registerLimiter,
  resetLimiter,
} from "../../middleware/rateLimit.middleware";

export const authRouter = Router();

authRouter.post("/register", registerLimiter, authController.register);
authRouter.post("/register-customer", registerLimiter, authController.registerCustomer);
authRouter.post("/login", loginIpLimiter, loginEmailLimiter, loginAccountLimiter, authController.login);
// Wrong codes also lock the account for 15 minutes after 5.
authRouter.post("/login/two-factor", loginIpLimiter, authController.loginTwoFactor);
authRouter.post("/refresh", requireKnownOrigin, refreshLimiter, authController.refresh);
authRouter.post("/logout", requireKnownOrigin, authController.logout);
authRouter.post("/forgot-password", forgotIpLimiter, forgotEmailLimiter, authController.forgotPassword);
authRouter.get("/reset-password/requirements", resetLimiter, authController.resetRequirements);
authRouter.post("/reset-password", resetLimiter, authController.resetPassword);
authRouter.get("/invite", resetLimiter, authController.readInvite);
authRouter.post("/invite", resetLimiter, authController.acceptInvite);
authRouter.post("/verify-email", resetLimiter, authController.verifyEmail);
authRouter.post("/resend-verification", requireAuth, confirmEmailLimiter, authController.resendVerification);
authRouter.post("/change-email", requireAuth, accountPasswordLimiter, confirmEmailLimiter, authController.changeEmail);
authRouter.post("/change-password", requireAuth, accountPasswordLimiter, authController.changePassword);
// The devices this account is logged in on. Here, and not under /users/me, because only /auth gets the
// cookie that says which one is asking.
authRouter.get("/sessions", requireAuth, authController.listSessions);
authRouter.delete("/sessions", requireAuth, authController.logOutOthers);
authRouter.delete("/sessions/:sessionId", requireAuth, authController.logOutSession);
