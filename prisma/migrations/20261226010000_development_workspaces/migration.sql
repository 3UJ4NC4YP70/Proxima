-- || Created and Approved ||
--           BY
-- ||  Sujan Shrestha.         ||
-- Persistent, owner-scoped development workspace metadata and audit events.
CREATE TABLE "DevWorkspace" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "projectName" VARCHAR(120) NOT NULL,
    "repositoryId" VARCHAR(64),
    "repositoryName" VARCHAR(200),
    "defaultBranch" VARCHAR(255),
    "currentBranch" VARCHAR(255),
    "workingDirectory" VARCHAR(512) NOT NULL DEFAULT '/workspace',
    "executionSessionId" VARCHAR(80),
    "status" VARCHAR(24) NOT NULL DEFAULT 'active',
    "providerName" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastAccessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DevWorkspace_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DevWorkspace_providerName_key" ON "DevWorkspace"("providerName");
CREATE INDEX "DevWorkspace_ownerId_lastAccessedAt_idx" ON "DevWorkspace"("ownerId", "lastAccessedAt" DESC);
CREATE INDEX "DevWorkspace_ownerId_repositoryName_idx" ON "DevWorkspace"("ownerId", "repositoryName");

CREATE TABLE "WorkspaceAuditEvent" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "workspaceId" TEXT,
    "action" VARCHAR(64) NOT NULL,
    "status" VARCHAR(24) NOT NULL,
    "durationMs" INTEGER,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceAuditEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WorkspaceAuditEvent_ownerId_createdAt_idx" ON "WorkspaceAuditEvent"("ownerId", "createdAt" DESC);
CREATE INDEX "WorkspaceAuditEvent_workspaceId_createdAt_idx" ON "WorkspaceAuditEvent"("workspaceId", "createdAt" DESC);

ALTER TABLE "DevWorkspace"
    ADD CONSTRAINT "DevWorkspace_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkspaceAuditEvent"
    ADD CONSTRAINT "WorkspaceAuditEvent_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WorkspaceAuditEvent"
    ADD CONSTRAINT "WorkspaceAuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "DevWorkspace"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
