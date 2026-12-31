-- Rolls back 20270310090000_pause_shop. Lost: which shops are paused and why. They stay closed, and their owners can open them again.
ALTER TABLE "Tenant" DROP COLUMN "openBeforePause", DROP COLUMN "pausedReason", DROP COLUMN "pausedAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270310090000_pause_shop';
