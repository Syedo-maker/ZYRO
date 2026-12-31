-- Rolls back 20270115090000_shop_setup_confirmed_email. Lost: which emails were confirmed, unused links, and
-- which shops were closed (they are all open again). Emails keep their lower case.
DROP TABLE IF EXISTS "EmailVerification";
ALTER TABLE "Tenant" DROP COLUMN "isOpen";
ALTER TABLE "User" DROP COLUMN "emailVerifiedAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270115090000_shop_setup_confirmed_email';
