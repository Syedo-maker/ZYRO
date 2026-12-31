-- Pages a shop writes itself (about, size guide, questions), and the menu its owner chooses (launch plan, phase 6).
CREATE TABLE "StorePage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StorePage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StorePage_tenantId_slug_key" ON "StorePage"("tenantId", "slug");
ALTER TABLE "StorePage" ADD CONSTRAINT "StorePage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Tenant" ADD COLUMN "menu" JSONB;
