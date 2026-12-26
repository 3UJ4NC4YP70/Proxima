-- || Created and Approved ||
--           BY
-- ||  Sujan Shrestha.         ||
-- Optional per-user GitHub repository connector. Tokens are encrypted by the app.
CREATE TABLE "GithubConnection" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "githubUserId" TEXT NOT NULL,
    "githubLogin" TEXT NOT NULL,
    "accessTokenEncrypted" TEXT NOT NULL,
    "refreshTokenEncrypted" TEXT,
    "scope" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GithubConnection_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GithubConnection_userId_key" ON "GithubConnection"("userId");
CREATE UNIQUE INDEX "GithubConnection_githubUserId_key" ON "GithubConnection"("githubUserId");

ALTER TABLE "GithubConnection"
    ADD CONSTRAINT "GithubConnection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
