-- Rolls back 20270225090000_devices. Nobody is logged out; the list of devices is lost.
DROP INDEX "RefreshToken_userId_sessionId_idx";
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");
ALTER TABLE "RefreshToken" DROP COLUMN "sessionId", DROP COLUMN "startedAt", DROP COLUMN "userAgent";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270225090000_devices';
