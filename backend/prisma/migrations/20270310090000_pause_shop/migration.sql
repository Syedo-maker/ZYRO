-- A shop ZYRO has paused, why, and whether to open it again afterwards (launch plan, phase 9).
ALTER TABLE "Tenant" ADD COLUMN "pausedAt" TIMESTAMP(3), ADD COLUMN "pausedReason" TEXT, ADD COLUMN "openBeforePause" BOOLEAN NOT NULL DEFAULT false;
