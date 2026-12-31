-- Rolls back 20270101090000_product_variants. Stock of a product's variants is added up into one row for
-- the product; which option each unit was is lost, and so are the options on order lines (the title
-- snapshot still names them).
DROP TRIGGER IF EXISTS "InventoryLevel_default_variant" ON "InventoryLevel";
DROP TRIGGER IF EXISTS "StockMovement_default_variant" ON "StockMovement";
DROP TRIGGER IF EXISTS "OrderItem_default_variant" ON "OrderItem";
DROP FUNCTION IF EXISTS "default_variant_id"();
DROP INDEX IF EXISTS "InventoryLevel_tenantId_locationId_variantId_key";
DROP INDEX IF EXISTS "StockMovement_tenantId_variantId_createdAt_idx";
DROP INDEX IF EXISTS "StockMovement_tenantId_createdAt_idx";

UPDATE "InventoryLevel" l SET "quantity" = t.total
FROM (SELECT min("id") AS id, sum("quantity") AS total FROM "InventoryLevel" GROUP BY "tenantId", "locationId", "productId") t
WHERE l."id" = t.id;
DELETE FROM "InventoryLevel" WHERE "id" NOT IN (SELECT min("id") FROM "InventoryLevel" GROUP BY "tenantId", "locationId", "productId");

ALTER TABLE "InventoryLevel" DROP COLUMN "variantId";
ALTER TABLE "StockMovement" DROP COLUMN "variantId", DROP COLUMN "reason";
ALTER TABLE "OrderItem" DROP COLUMN "variantId", DROP COLUMN "variantTitle";
CREATE UNIQUE INDEX "InventoryLevel_tenantId_locationId_productId_key" ON "InventoryLevel"("tenantId", "locationId", "productId");
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270101090000_product_variants';
