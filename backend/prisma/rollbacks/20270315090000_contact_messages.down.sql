-- Rolls back 20270315090000_contact_messages. Lost: questions and reports from the contact page. Export the inbox first.
DELETE FROM "Feedback" WHERE "rating" IS NULL;
ALTER TABLE "Feedback" ALTER COLUMN "rating" SET NOT NULL;
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270315090000_contact_messages';
