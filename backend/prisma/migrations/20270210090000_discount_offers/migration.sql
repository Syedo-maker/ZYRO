-- Offers as well as codes (launch plan, phase 6): a discount that applies by itself, free delivery, buy some and
-- get some free, a first day, and a code each customer can use once.
ALTER TYPE "DiscountType" ADD VALUE 'FREE_SHIPPING';
ALTER TYPE "DiscountType" ADD VALUE 'BUY_X_GET_Y';

ALTER TABLE "DiscountCode"
  ADD COLUMN "automatic" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "startsAt" TIMESTAMP(3),
  ADD COLUMN "oncePerCustomer" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "buyQuantity" INTEGER,
  ADD COLUMN "getQuantity" INTEGER,
  ADD COLUMN "productIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Compared as text: a new enum value cannot be used in the transaction that adds it.
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_buy_get_check" CHECK (
  CASE WHEN "type"::text = 'BUY_X_GET_Y'
    THEN "buyQuantity" >= 1 AND "getQuantity" >= 1 AND "buyQuantity" IS NOT NULL AND "getQuantity" IS NOT NULL
    ELSE "buyQuantity" IS NULL AND "getQuantity" IS NULL END);
-- The earlier rules were for codes with an amount only.
ALTER TABLE "DiscountCode" DROP CONSTRAINT "DiscountCode_code_upper", DROP CONSTRAINT "DiscountCode_value_positive";
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_code_upper" CHECK ("automatic" OR ("code" = upper("code") AND "code" ~ '^[A-Z0-9_-]{3,30}$'));
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_value_check" CHECK (
  CASE WHEN "type"::text IN ('PERCENTAGE', 'FIXED') THEN "value" > 0 ELSE "value" = 0 END);
-- An automatic discount has no code to run out of, and no shopper to ask who they are.
ALTER TABLE "DiscountCode" ADD CONSTRAINT "DiscountCode_automatic_check" CHECK (NOT "automatic" OR ("usageLimit" IS NULL AND NOT "oncePerCustomer"));
