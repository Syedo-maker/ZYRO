-- Rolls back 20270305090000_shop_addresses. Lost: every shop's earlier addresses (links to them stop working), and
-- which domains work (each is checked again if this migration is applied again).
ALTER TABLE "Tenant" DROP COLUMN "domainFailingAt", DROP COLUMN "domainReadyAt";
DROP TABLE "OldShopAddress";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270305090000_shop_addresses';
