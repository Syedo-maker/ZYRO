-- Reverses migrations/20261231100000_orders_customers_messages, in one step:
--   npx prisma db execute --file prisma/rollbacks/20261231100000_orders_customers_messages.down.sql --schema prisma/schema.prisma
-- Orders, items, payments and stock stay as they are. Lost: order history and notes, tags, draft orders,
-- return requests, tracking links, customer notes and unsent emails. The old shape allows one shipment
-- per order and one refund per payment, so extra shipments are dropped (the first is kept) and the refunds
-- of a payment are added together into the first one: the amount paid back does not change.
DROP TABLE IF EXISTS "OutboxEmail";
DROP TABLE IF EXISTS "ReturnRequest";
DROP TABLE IF EXISTS "DraftOrder";
DROP TABLE IF EXISTS "OrderEvent";
DROP TABLE IF EXISTS "ShipmentItem";

UPDATE "Refund" r SET "amount" = t."total"
FROM (SELECT "paymentId", sum("amount") AS "total" FROM "Refund" GROUP BY "paymentId" HAVING count(*) > 1) t
WHERE r."paymentId" = t."paymentId" AND r."id" = (SELECT x."id" FROM "Refund" x WHERE x."paymentId" = t."paymentId" ORDER BY x."createdAt", x."id" LIMIT 1);
DELETE FROM "Refund" r WHERE r."id" <> (SELECT x."id" FROM "Refund" x WHERE x."paymentId" = r."paymentId" ORDER BY x."createdAt", x."id" LIMIT 1);
ALTER TABLE "Refund" DROP COLUMN "attemptId";
DROP TABLE IF EXISTS "RefundAttempt";
DROP INDEX IF EXISTS "Refund_paymentId_idx";
CREATE UNIQUE INDEX "Refund_paymentId_key" ON "Refund"("paymentId");

DELETE FROM "Shipment" s WHERE s."id" <> (SELECT x."id" FROM "Shipment" x WHERE x."orderId" = s."orderId" ORDER BY (x."status" = 'CANCELLED'), x."createdAt", x."id" LIMIT 1);
ALTER TABLE "Shipment" DROP COLUMN "createdAt";
DROP INDEX IF EXISTS "Shipment_orderId_idx";
CREATE UNIQUE INDEX "Shipment_orderId_key" ON "Shipment"("orderId");

ALTER TABLE "OrderItem" DROP CONSTRAINT IF EXISTS "OrderItem_cancelled_within_returned";
ALTER TABLE "OrderItem" DROP COLUMN "cancelledQuantity";
DROP INDEX IF EXISTS "Order_tenantId_createdAt_idx";
ALTER TABLE "Order" DROP COLUMN "fulfilment", DROP COLUMN "tags", DROP COLUMN "trackingToken";
DROP INDEX IF EXISTS "Customer_tenantId_phoneKey_idx";
ALTER TABLE "Customer" DROP COLUMN "note", DROP COLUMN "phoneKey", DROP COLUMN "tags";
ALTER TABLE "Tenant" DROP COLUMN "contactEmail", DROP COLUMN "contactPhone";

DROP TYPE IF EXISTS "OutboxStatus";
DROP TYPE IF EXISTS "ReturnRequestStatus";
DROP TYPE IF EXISTS "DraftOrderStatus";
DROP TYPE IF EXISTS "RefundAttemptStatus";
DROP TYPE IF EXISTS "OrderFulfilment";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231100000_orders_customers_messages';
