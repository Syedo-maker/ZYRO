-- Checkout, delivery and tax (launch plan, phase 4). Everything here only adds.

-- Delivery areas: the cities one covers (none means everywhere else), a subtotal from which it is free,
-- and how many days it takes. Areas written before keep working as "everywhere".
ALTER TABLE "ShippingZone" ADD COLUMN "cities" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ShippingZone" ADD COLUMN "freeAbove" DECIMAL(10,2);
ALTER TABLE "ShippingZone" ADD COLUMN "minDays" INTEGER;
ALTER TABLE "ShippingZone" ADD COLUMN "maxDays" INTEGER;
ALTER TABLE "ShippingZone" ALTER COLUMN "region" SET DEFAULT '';
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_days_check" CHECK ("minDays" IS NULL OR "maxDays" IS NULL OR ("minDays" >= 0 AND "minDays" <= "maxDays"));
ALTER TABLE "ShippingZone" ADD CONSTRAINT "ShippingZone_freeAbove_check" CHECK ("freeAbove" IS NULL OR "freeAbove" >= 0);

-- Whether the shop's prices already hold the tax. Kept on each order, because the shop can change it.
ALTER TABLE "Tenant" ADD COLUMN "pricesIncludeTax" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Order" ADD COLUMN "taxIncluded" BOOLEAN NOT NULL DEFAULT false;
-- The delivery the shopper chose, as it was called and promised then.
ALTER TABLE "Order" ADD COLUMN "shippingMethod" TEXT;
ALTER TABLE "Order" ADD COLUMN "deliveryMinDays" INTEGER;
ALTER TABLE "Order" ADD COLUMN "deliveryMaxDays" INTEGER;

-- Addresses a signed-in shopper chose to keep, for the next checkout in any shop.
CREATE TABLE "SavedAddress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state" TEXT,
    "postalCode" TEXT,
    "country" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SavedAddress_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SavedAddress_userId_usedAt_idx" ON "SavedAddress"("userId", "usedAt");
ALTER TABLE "SavedAddress" ADD CONSTRAINT "SavedAddress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
