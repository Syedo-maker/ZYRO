-- Rolls back 20270215090000_campaigns. Lost: the emails written and sent, and who agreed to or stopped them. Do not
-- email customers from another tool afterwards on the strength of an older list: people may have stopped since.
DROP TABLE "CampaignEmail";
DROP TABLE "Campaign";
DROP TYPE "CampaignStatus";
ALTER TABLE "Customer" DROP COLUMN "offersAgreedAt", DROP COLUMN "offersStoppedAt";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270215090000_campaigns';
