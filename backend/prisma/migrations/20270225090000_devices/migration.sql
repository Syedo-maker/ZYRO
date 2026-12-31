-- The devices an account is logged in on (launch plan, phase 8). A log-in made before this keeps working as a device of its own.
ALTER TABLE "RefreshToken" ADD COLUMN "sessionId" TEXT NOT NULL DEFAULT (gen_random_uuid())::text,
ADD COLUMN "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "userAgent" TEXT;
UPDATE "RefreshToken" SET "startedAt" = "createdAt";
DROP INDEX "RefreshToken_userId_idx";
CREATE INDEX "RefreshToken_userId_sessionId_idx" ON "RefreshToken"("userId", "sessionId");
