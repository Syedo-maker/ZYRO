-- Rolls back 20270205090000_payment_paid_at. Lost: when each cash delivery and transfer was paid (the order's history still says it).
DROP TRIGGER IF EXISTS "Payment_paid_at" ON "Payment";
DROP FUNCTION IF EXISTS "payment_paid_at"();
DROP INDEX IF EXISTS "Payment_tenantId_paidAt_idx";
ALTER TABLE "Payment" DROP COLUMN "paidAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270205090000_payment_paid_at';
