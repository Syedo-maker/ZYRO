-- Shop setup and confirmed emails (launch plan, phase 8). Adds columns and a table; the last statement
-- rewrites sign-in emails in lower case.

-- When the owner of the account showed that the email is theirs. Accounts from before start unconfirmed.
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3);

-- Whether the shop takes orders and shows itself to shoppers. Shops from before stay open.
ALTER TABLE "Tenant" ADD COLUMN "isOpen" BOOLEAN NOT NULL DEFAULT true;

-- Links that confirm an email: the one an account signed up with, or a new one it wants to change to.
CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "EmailVerification_tokenHash_key" ON "EmailVerification"("tokenHash");
CREATE INDEX "EmailVerification_userId_idx" ON "EmailVerification"("userId");
ALTER TABLE "EmailVerification" ADD CONSTRAINT "EmailVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Sam@Shop.com and sam@shop.com are one person: sign-in now ignores capitals. Two accounts that differ only
-- in capitals are left as they are (find them with: SELECT lower("email") FROM "User" GROUP BY 1 HAVING count(*) > 1).
UPDATE "User" u SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (SELECT 1 FROM "User" o WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email"));
