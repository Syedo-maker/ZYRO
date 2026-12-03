-- Reverses migrations/20261204090000_platform_admin_security, in one step:
--   npx prisma db execute --file prisma/rollbacks/20261204090000_platform_admin_security.down.sql --schema prisma/schema.prisma
-- It drops the two-step login, recovery code and security log tables and removes the migration from
-- Prisma's history. Every platform admin's two-step login is switched off (their passwords stay), and
-- the security log is lost: export it first. Remove the three models (and their User relations) from
-- schema.prisma too if the rollback is meant to stay.
DROP TABLE IF EXISTS "AdminRecoveryCode";
DROP TABLE IF EXISTS "AdminTwoFactor";
DROP TABLE IF EXISTS "SecurityAuditEvent";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261204090000_platform_admin_security';
