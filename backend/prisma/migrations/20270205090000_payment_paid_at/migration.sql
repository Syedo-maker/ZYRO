-- When a payment's money arrived (launch plan, phase 5). Cash on delivery and transfers are recorded with the
-- order and paid later, so "createdAt" cannot say what came in this month.
ALTER TABLE "Payment" ADD COLUMN "paidAt" TIMESTAMP(3);

-- Payments from before: the moment the order's history says the money came, otherwise when it was recorded.
UPDATE "Payment" p SET "paidAt" = COALESCE(
  CASE WHEN p."method" IN ('COD', 'BANK_TRANSFER') THEN (SELECT max(e."createdAt") FROM "OrderEvent" e WHERE e."orderId" = p."orderId" AND e."type" = 'payment_received') END,
  p."createdAt")
WHERE p."status" IN ('SUCCEEDED', 'REFUNDED');

-- Set by the database, so no way of taking a payment can forget it. Taken at once: when it was recorded.
CREATE FUNCTION "payment_paid_at"() RETURNS trigger AS $$
BEGIN
  IF NEW."paidAt" IS NULL AND NEW."status" IN ('SUCCEEDED', 'REFUNDED') THEN
    NEW."paidAt" := CASE WHEN TG_OP = 'INSERT' THEN NEW."createdAt" ELSE (now() AT TIME ZONE 'UTC') END;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "Payment_paid_at" BEFORE INSERT OR UPDATE ON "Payment" FOR EACH ROW EXECUTE FUNCTION "payment_paid_at"();

CREATE INDEX "Payment_tenantId_paidAt_idx" ON "Payment"("tenantId", "paidAt");
