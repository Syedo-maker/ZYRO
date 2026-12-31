-- Rolls back 20270220090000_shop_pages. Lost: the pages shops wrote and the menus they chose; shops show their categories again.
ALTER TABLE "Tenant" DROP COLUMN "menu";
DROP TABLE "StorePage";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270220090000_shop_pages';
