-- Who changed what in a shop, and a shop its owner asked to delete (launch plan, phase 8).
CREATE TABLE "ShopActivity" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT,
    "who" TEXT NOT NULL,
    "what" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShopActivity_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShopActivity_tenantId_createdAt_idx" ON "ShopActivity"("tenantId", "createdAt");
CREATE INDEX "ShopActivity_createdAt_idx" ON "ShopActivity"("createdAt");
CREATE INDEX "ShopActivity_userId_idx" ON "ShopActivity"("userId");
ALTER TABLE "ShopActivity" ADD CONSTRAINT "ShopActivity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tenant" ADD COLUMN "deleteAt" TIMESTAMP(3);
CREATE INDEX "Tenant_deleteAt_idx" ON "Tenant"("deleteAt");
