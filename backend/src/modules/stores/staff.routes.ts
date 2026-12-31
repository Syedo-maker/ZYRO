import { Router } from "express";
import { requireAuth } from "../../middleware/requireAuth.middleware";
import { withTenantContext } from "../../middleware/tenantContext.middleware";
import { requireOwner } from "../../middleware/requireOwner.middleware";
import { staffController } from "./staff.controller";
import { staffInvite } from "./staffInvite.service";
import { inviteStaffSchema } from "./staff.validation";
import { answer, parse } from "../../lib/http";
import { staffInviteLimiter } from "../../middleware/rateLimit.middleware";

// Mounted at /stores/:storeId/staff; see app.ts. Owner-only: staff cannot manage staff.
export const staffRouter = Router({ mergeParams: true });

staffRouter.get("/", requireAuth, withTenantContext, requireOwner, staffController.list);
staffRouter.post("/", requireAuth, withTenantContext, requireOwner, staffController.create);
staffRouter.patch("/:staffId", requireAuth, withTenantContext, requireOwner, staffController.updateRole);
staffRouter.delete("/:staffId", requireAuth, withTenantContext, requireOwner, staffController.remove);

const owner = [requireAuth, withTenantContext, requireOwner];
staffRouter.get("/invites", owner, answer((req) => staffInvite.list(req.params.storeId)));
staffRouter.post("/invites", owner, staffInviteLimiter, answer((req) => staffInvite.send(req.params.storeId, req.userId!, parse(inviteStaffSchema, req.body)), 201));
staffRouter.delete("/invites/:inviteId", owner, answer((req) => staffInvite.cancel(req.params.storeId, req.params.inviteId)));
