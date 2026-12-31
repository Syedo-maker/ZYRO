-- A shop's earlier addresses, which go on opening it, and its own domain once it works (launch plan, phase 8).
CREATE TABLE "OldShopAddress" (
    "slug" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OldShopAddress_pkey" PRIMARY KEY ("slug")
);
CREATE INDEX "OldShopAddress_tenantId_idx" ON "OldShopAddress"("tenantId");
ALTER TABLE "OldShopAddress" ADD CONSTRAINT "OldShopAddress_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tenant" ADD COLUMN "domainReadyAt" TIMESTAMP(3), ADD COLUMN "domainFailingAt" TIMESTAMP(3);
