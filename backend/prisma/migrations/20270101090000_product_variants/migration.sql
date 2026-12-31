-- Phase 3 of the launch plan: stock, stock history and order lines are kept per variant (a size, a colour).
-- A product without options has one variant whose id is the product's own id, so every existing row is
-- filled from "productId" and nothing else about it changes.

-- AlterTable
ALTER TABLE "InventoryLevel" ADD COLUMN "variantId" TEXT;
ALTER TABLE "StockMovement" ADD COLUMN "variantId" TEXT, ADD COLUMN "reason" TEXT;
ALTER TABLE "OrderItem" ADD COLUMN "variantId" TEXT, ADD COLUMN "variantTitle" TEXT;

UPDATE "InventoryLevel" SET "variantId" = "productId";
UPDATE "StockMovement" SET "variantId" = "productId";
UPDATE "OrderItem" SET "variantId" = "productId";

-- While a deploy is under way the old server still writes these tables, and it does not know the column.
CREATE FUNCTION "default_variant_id"() RETURNS trigger AS $$
BEGIN
  IF NEW."variantId" IS NULL THEN NEW."variantId" := NEW."productId"; END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "InventoryLevel_default_variant" BEFORE INSERT ON "InventoryLevel" FOR EACH ROW EXECUTE FUNCTION "default_variant_id"();
CREATE TRIGGER "StockMovement_default_variant" BEFORE INSERT ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION "default_variant_id"();
CREATE TRIGGER "OrderItem_default_variant" BEFORE INSERT ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION "default_variant_id"();

ALTER TABLE "InventoryLevel" ALTER COLUMN "variantId" SET NOT NULL;
ALTER TABLE "StockMovement" ALTER COLUMN "variantId" SET NOT NULL;
ALTER TABLE "OrderItem" ALTER COLUMN "variantId" SET NOT NULL;

-- DropIndex
DROP INDEX "InventoryLevel_tenantId_locationId_productId_key";

-- CreateIndex
CREATE UNIQUE INDEX "InventoryLevel_tenantId_locationId_variantId_key" ON "InventoryLevel"("tenantId", "locationId", "variantId");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_variantId_createdAt_idx" ON "StockMovement"("tenantId", "variantId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_tenantId_createdAt_idx" ON "StockMovement"("tenantId", "createdAt");
