-- Phase 2 of the launch plan: shipping apart from payment, several shipments and refunds per order,
-- order history, notes and tags, draft orders, return requests, tracking links and an email outbox.
-- Only adds: two unique indexes go away (one shipment per order, one refund per payment).

-- CreateEnum
CREATE TYPE "OrderFulfilment" AS ENUM ('NOT_NEEDED', 'UNSHIPPED', 'PARTIAL', 'SHIPPED', 'DELIVERED');

-- CreateEnum
CREATE TYPE "RefundAttemptStatus" AS ENUM ('OPEN', 'DONE', 'FAILED');

-- CreateEnum
CREATE TYPE "DraftOrderStatus" AS ENUM ('OPEN', 'PLACED');

-- CreateEnum
CREATE TYPE "ReturnRequestStatus" AS ENUM ('REQUESTED', 'APPROVED', 'DECLINED', 'CLOSED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'FAILED', 'SKIPPED');

-- DropIndex
DROP INDEX "Refund_paymentId_key";

-- DropIndex
DROP INDEX "Shipment_orderId_key";

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "contactPhone" TEXT;

-- AlterTable
ALTER TABLE "Customer" ADD COLUMN     "note" TEXT,
ADD COLUMN     "phoneKey" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "fulfilment" "OrderFulfilment" NOT NULL DEFAULT 'UNSHIPPED',
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "trackingToken" TEXT NOT NULL DEFAULT replace(((gen_random_uuid())::text || (gen_random_uuid())::text), '-'::text, ''::text);

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "cancelledQuantity" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN     "attemptId" TEXT;

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "ShipmentItem" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "ShipmentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefundAttempt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "RefundAttemptStatus" NOT NULL DEFAULT 'OPEN',
    "openKey" TEXT,
    "fingerprint" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "allocations" JSONB NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "reason" TEXT,
    "restock" BOOLEAN NOT NULL DEFAULT false,
    "cancelsOrder" BOOLEAN NOT NULL DEFAULT false,
    "returnRequestId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "RefundAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT,
    "data" JSONB,
    "actorUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DraftOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "status" "DraftOrderStatus" NOT NULL DEFAULT 'OPEN',
    "customerId" TEXT,
    "name" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" JSONB,
    "items" JSONB NOT NULL,
    "shippingAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discountReason" TEXT,
    "note" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "orderId" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DraftOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnRequest" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "ReturnRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "items" JSONB NOT NULL,
    "reason" TEXT NOT NULL,
    "openKey" TEXT,
    "reply" TEXT,
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReturnRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEmail" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "data" JSONB,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShipmentItem_orderItemId_idx" ON "ShipmentItem"("orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentItem_shipmentId_orderItemId_key" ON "ShipmentItem"("shipmentId", "orderItemId");

-- CreateIndex
CREATE UNIQUE INDEX "RefundAttempt_openKey_key" ON "RefundAttempt"("openKey");

-- CreateIndex
CREATE INDEX "RefundAttempt_tenantId_idx" ON "RefundAttempt"("tenantId");

-- CreateIndex
CREATE INDEX "RefundAttempt_orderId_idx" ON "RefundAttempt"("orderId");

-- CreateIndex
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderEvent_tenantId_idx" ON "OrderEvent"("tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "DraftOrder_orderId_key" ON "DraftOrder"("orderId");

-- CreateIndex
CREATE INDEX "DraftOrder_tenantId_status_updatedAt_idx" ON "DraftOrder"("tenantId", "status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReturnRequest_openKey_key" ON "ReturnRequest"("openKey");

-- CreateIndex
CREATE INDEX "ReturnRequest_tenantId_status_createdAt_idx" ON "ReturnRequest"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ReturnRequest_orderId_idx" ON "ReturnRequest"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEmail_dedupeKey_key" ON "OutboxEmail"("dedupeKey");

-- CreateIndex
CREATE INDEX "OutboxEmail_status_nextAttemptAt_idx" ON "OutboxEmail"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "OutboxEmail_orderId_idx" ON "OutboxEmail"("orderId");

-- CreateIndex
CREATE INDEX "OutboxEmail_tenantId_idx" ON "OutboxEmail"("tenantId");

-- CreateIndex
CREATE INDEX "Customer_tenantId_phoneKey_idx" ON "Customer"("tenantId", "phoneKey");

-- CreateIndex
CREATE UNIQUE INDEX "Order_trackingToken_key" ON "Order"("trackingToken");

-- CreateIndex
CREATE INDEX "Order_tenantId_createdAt_idx" ON "Order"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "Refund_paymentId_idx" ON "Refund"("paymentId");

-- CreateIndex
CREATE INDEX "Refund_attemptId_idx" ON "Refund"("attemptId");

-- CreateIndex
CREATE INDEX "Shipment_orderId_idx" ON "Shipment"("orderId");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "RefundAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundAttempt" ADD CONSTRAINT "RefundAttempt_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefundAttempt" ADD CONSTRAINT "RefundAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftOrder" ADD CONSTRAINT "DraftOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftOrder" ADD CONSTRAINT "DraftOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DraftOrder" ADD CONSTRAINT "DraftOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEmail" ADD CONSTRAINT "OutboxEmail_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OutboxEmail" ADD CONSTRAINT "OutboxEmail_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The rules a line can never break, whatever the code above it does.
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_cancelled_within_returned" CHECK ("cancelledQuantity" >= 0 AND "cancelledQuantity" <= "returnedQuantity" AND "returnedQuantity" <= "quantity");
ALTER TABLE "ShipmentItem" ADD CONSTRAINT "ShipmentItem_quantity_positive" CHECK ("quantity" > 0);

-- Copy what is already there into the new shape.

-- 1. An order that left (or was delivered for cash) without a shipment record gets one, so what is
--    still to be shipped can always be worked out from the shipments.
INSERT INTO "Shipment" ("id", "tenantId", "orderId", "status", "shippedAt", "deliveredAt", "createdAt")
SELECT 'mig' || replace(gen_random_uuid()::text, '-', ''), o."tenantId", o."id",
       (CASE WHEN o."status" = 'COMPLETED' THEN 'DELIVERED' ELSE 'SHIPPED' END)::"ShipmentStatus",
       o."updatedAt", CASE WHEN o."status" = 'COMPLETED' THEN o."updatedAt" END, o."updatedAt"
FROM "Order" o
WHERE o."channel" = 'ONLINE' AND o."status" IN ('FULFILLED', 'COMPLETED')
  AND NOT EXISTS (SELECT 1 FROM "Shipment" s WHERE s."orderId" = o."id");

UPDATE "Shipment" s SET "createdAt" = COALESCE(s."shippedAt", o."createdAt") FROM "Order" o WHERE o."id" = s."orderId";

-- 2. Until now a shipment always held the whole order.
INSERT INTO "ShipmentItem" ("id", "shipmentId", "orderItemId", "quantity")
SELECT 'mig' || replace(gen_random_uuid()::text, '-', ''), s."id", i."id", i."quantity"
FROM "Shipment" s JOIN "OrderItem" i ON i."orderId" = s."orderId"
WHERE i."quantity" > 0;

-- 3. The shipping state of every order.
UPDATE "Order" o SET "fulfilment" = (CASE
    WHEN o."channel" = 'POS' THEN 'NOT_NEEDED'
    WHEN EXISTS (SELECT 1 FROM "Shipment" s WHERE s."orderId" = o."id" AND s."status" = 'DELIVERED') THEN 'DELIVERED'
    WHEN EXISTS (SELECT 1 FROM "Shipment" s WHERE s."orderId" = o."id" AND s."status" = 'SHIPPED') THEN 'SHIPPED'
    ELSE 'UNSHIPPED' END)::"OrderFulfilment";

-- 4. Phone numbers, by their last 10 digits (the same rule as hashPhone).
UPDATE "Customer" SET "phoneKey" = right(regexp_replace("phone", '\D', '', 'g'), 10)
WHERE "phone" IS NOT NULL AND length(regexp_replace("phone", '\D', '', 'g')) >= 8;

-- 5. The history starts with the one thing known about every order.
INSERT INTO "OrderEvent" ("id", "tenantId", "orderId", "type", "createdAt")
SELECT 'mig' || replace(gen_random_uuid()::text, '-', ''), o."tenantId", o."id", 'placed', o."createdAt" FROM "Order" o;
