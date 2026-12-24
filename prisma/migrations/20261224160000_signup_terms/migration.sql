-- || Created and Approved ||
--           BY
-- ||  Sujan Shrestha.         ||
-- New-user sign-up: record acceptance of the Terms of Use and Privacy Policy.
ALTER TABLE "User" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "termsVersion" VARCHAR(20);
