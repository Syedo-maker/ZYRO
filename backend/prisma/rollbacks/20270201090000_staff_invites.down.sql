-- Rolls back 20270201090000_staff_invites. Lost: invitations nobody has accepted yet. People who joined stay.
DROP TABLE IF EXISTS "StaffInvite";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20270201090000_staff_invites';
