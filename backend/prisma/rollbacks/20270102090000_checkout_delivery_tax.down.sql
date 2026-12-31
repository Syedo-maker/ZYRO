-- Rolls back 20270102090000_checkout_delivery_tax. Lost: which cities an area covers, free delivery limits,
-- delivery days, saved addresses, and which orders were sold at prices holding their tax (their totals stay).
DROP TABLE IF EXISTS "SavedAddress";
ALTER TABLE "Order" DROP COLUMN "taxIncluded", DROP COLUMN "shippingMethod", DROP COLUMN "deliveryMinDays", DROP COLUMN "deliveryMaxDays";
ALTER TABLE "Tenant" DROP COLUMN "pricesIncludeTax";
ALTER TABLE "ShippingZone" DROP CONSTRAINT "ShippingZone_days_check", DROP CONSTRAINT "ShippingZone_freeAbove_check";
ALTER TABLE "ShippingZone" ALTER COLUMN "region" DROP DEFAULT;
ALTER TABLE "ShippingZone" DROP COLUMN "cities", DROP COLUMN "freeAbove", DROP COLUMN "minDays", DROP COLUMN "maxDays";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270102090000_checkout_delivery_tax';
