-- Reverses migrations/20261231110000_recount_paid_orders:
--   npx prisma db execute --file prisma/rollbacks/20261231110000_recount_paid_orders.down.sql --schema prisma/schema.prisma
-- Nothing to undo: the counters stay as a recount from the orders gives them.
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261231110000_recount_paid_orders';
