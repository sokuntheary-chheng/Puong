-- Accounts that existed before email verification was introduced are treated
-- as verified from the day they were created: they were never asked to prove
-- the address, and a banner asking them to now would be noise. New accounts
-- start with NULL and verify through the emailed link.
UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;
