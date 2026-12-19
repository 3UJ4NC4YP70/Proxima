-- || Created and Approved ||
--           BY
-- ||  Sujan Shrestha.         ||
-- Admin accounts: server-assigned role + local password hash (scrypt).
-- Regular users keep role=USER and passwordHash=NULL (they sign in via OAuth).
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';
ALTER TABLE "User" ADD COLUMN "passwordHash" TEXT;
