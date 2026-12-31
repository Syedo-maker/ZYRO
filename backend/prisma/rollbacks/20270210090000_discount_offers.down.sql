-- Rolls back 20270210090000_discount_offers. Offers of the new kinds, and automatic ones, stay in the list for the
-- orders that used them, but switched off, renamed OFFER-..., the new kinds as an amount off of 0.01: the earlier version cannot apply them.
-- Lost: first days, once-per-customer, and what each offer was made of.
UPDATE "DiscountCode" SET "active" = false WHERE "automatic" OR "type"::text IN ('FREE_SHIPPING', 'BUY_X_GET_Y');
ALTER TABLE "DiscountCode" DROP CONSTRAINT "DiscountCode_automatic_check", DROP CONSTRAINT "DiscountCode_buy_get_check",
  DROP CONSTRAINT "DiscountCode_code_upper", DROP CONSTRAINT "DiscountCode_value_check", DROP CONSTRAINT "DiscountCode_percentage_max";
UPDATE "DiscountCode" SET "code" = 'OFFER-' || upper(right("id", 24)) WHERE "automatic";
ALTER TABLE "DiscountCode"
  DROP COLUMN "automatic", DROP COLUMN "startsAt", DROP COLUMN "oncePerCustomer",
  DROP COLUMN "buyQuantity", DROP COLUMN "getQuantity", DROP COLUMN "productIds";
CREATE TYPE "DiscountType_old" AS ENUM ('PERCENTAGE', 'FIXED');
UPDATE "DiscountCode" SET "value" = 0.01 WHERE "type"::text IN ('FREE_SHIPPING', 'BUY_X_GET_Y');
ALTER TABLE "DiscountCode" ALTER COLUMN "type" TYPE "DiscountType_old"
  USING (CASE WHEN "type"::text = 'PERCENTAGE' THEN 'PERCENTAGE' ELSE 'FIXED' END)::"DiscountType_old";
DROP TYPE "DiscountType";
ALTER TYPE "DiscountType_old" RENAME TO "DiscountType";
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_code_upper" CHECK ("code" = upper("code") AND "code" ~ '^[A-Z0-9_-]{3,30}$');
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_value_positive" CHECK ("value" > 0);
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_percentage_max" CHECK ("type" <> 'PERCENTAGE' OR "value" <= 100);
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270210090000_discount_offers';
