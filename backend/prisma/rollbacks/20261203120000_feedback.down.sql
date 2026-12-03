-- Reverses migrations/20261203120000_feedback, in one step:
--   npx prisma db execute --file prisma/rollbacks/20261203120000_feedback.down.sql --schema prisma/schema.prisma
-- It drops the feedback table and removes the migration from Prisma's history, so `prisma migrate deploy`
-- can apply it again. Every feedback message, status and admin note is lost: export the inbox as CSV
-- first. Remove the Feedback model (and User.feedback) from schema.prisma too if the rollback is meant to stay.
DROP TABLE IF EXISTS "Feedback";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261203120000_feedback';
