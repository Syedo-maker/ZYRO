-- Rolls back 20270301090000_activity_and_deletion. Lost: the activity of every shop. A shop waiting to be deleted is kept.
ALTER TABLE "Tenant" DROP COLUMN "deleteAt";
DROP TABLE "ShopActivity";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270301090000_activity_and_deletion';
