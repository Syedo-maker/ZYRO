-- Emails to customers who agreed to them (launch plan, phase 6).
-- When a customer agreed, and when they stopped them. Both kept: someone who stopped is not asked again by the shop.
ALTER TABLE "Customer" ADD COLUMN "offersAgreedAt" TIMESTAMP(3), ADD COLUMN "offersStoppedAt" TIMESTAMP(3);

CREATE TYPE "CampaignStatus" AS ENUM ('DRAFT', 'SENDING', 'SENT');
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audience" TEXT NOT NULL DEFAULT 'all',
    "discountCodeId" TEXT,
    "status" "CampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Campaign_tenantId_createdAt_idx" ON "Campaign"("tenantId", "createdAt");
CREATE INDEX "Campaign_status_idx" ON "Campaign"("status");
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_discountCodeId_fkey" FOREIGN KEY ("discountCodeId") REFERENCES "DiscountCode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One row per person. It names the customer and not their address, so erasing a person leaves nothing behind here.
CREATE TABLE "CampaignEmail" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "customerId" TEXT,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignEmail_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CampaignEmail_campaignId_customerId_key" ON "CampaignEmail"("campaignId", "customerId");
CREATE INDEX "CampaignEmail_status_nextAttemptAt_idx" ON "CampaignEmail"("status", "nextAttemptAt");
CREATE INDEX "CampaignEmail_tenantId_createdAt_idx" ON "CampaignEmail"("tenantId", "createdAt");
CREATE INDEX "CampaignEmail_customerId_idx" ON "CampaignEmail"("customerId");
ALTER TABLE "CampaignEmail" ADD CONSTRAINT "CampaignEmail_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampaignEmail" ADD CONSTRAINT "CampaignEmail_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampaignEmail" ADD CONSTRAINT "CampaignEmail_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
