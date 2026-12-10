<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# PROXIMA Agent Implementation — Cloud Sandbox Upgrade

Updated: **2026-12-09**

## 1. Status and hard gate

PROXIMA's existing `/sandbox` experience is an offline browser demo: its terminal and filesystem are
simulated in the browser. The agent foundation is real, but its tools are still deterministic/simulated
and its checkpoints live in PostgreSQL.

This upgrade adds the first real cloud execution layer:

- SDK-independent contracts in `src/lib/cloud/sandbox/types.ts`.
- Server-only Vercel Sandbox configuration and adapter.
- An authenticated, owner-isolated command API at `POST /api/cloud-sandbox/command`.
- Bounded command output, command timeouts, workspace path confinement, and file-size limits.
- Unit, adapter, and PGlite API integration tests.
- A credential-gated proof command at `npm run sandbox:proof`.

**The genuine Linux proof has not passed yet.** No Vercel OIDC/access credentials are available in the
current development environment. The proof command fails explicitly with
`CLOUD_SANDBOX_PROOF_NOT_CONFIGURED`; it never substitutes a local process, `node:vm`, or an iframe for
a cloud VM.

**Do not connect the agent to this adapter until `npm run sandbox:proof` exits 0 and prints a real
`CLOUD_SANDBOX_PROOF=...` record.** That record must show Linux, actual stdout/stderr/exit code, and
byte-for-byte file read-back.

## 2. Architecture

```text
Browser / future agent tool
             |
             | authenticated JSON request
             v
POST /api/cloud-sandbox/command
  - same-origin check
  - Auth.js user id
  - PostgreSQL rate limit
  - strict Zod command validation
             |
             v
src/lib/cloud/sandbox/service.ts
  - derives an opaque workspace name from user id + Vercel environment
  - never accepts a client-supplied sandbox name
             |
             v
CloudSandboxProvider (provider-neutral interface)
             |
             v
VercelSandboxProvider / VercelSandboxHandle
  - named persistent Linux MicroVM
  - /workspace root
  - bounded logs, real exit codes, file API, snapshots
             |
             v
Vercel Sandbox
```

### Preserved foundations

The upgrade does not replace Auth.js, Prisma, ownership checks, SSE chat, agent checkpoints, approval
gates, rate limits, or the existing UI. Those remain the application foundations. The cloud adapter is
a new server-only capability behind a narrow interface.

### Data ownership

| Data                                                             | System of record                                 |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| Users, conversations, agent checkpoints, approvals, rate limits  | PostgreSQL                                       |
| Workspace metadata, command events, job state (future phase)     | PostgreSQL                                       |
| Project files, installed packages, processes, sandbox filesystem | Vercel Sandbox snapshots                         |
| Ephemeral process memory                                         | The running VM only; not durable across sessions |

The current command endpoint derives its workspace name deterministically and does not yet persist a
workspace row. PostgreSQL metadata/event tables are a later phase, after the real execution proof.

## 3. Provider decision

**First provider: Vercel Sandbox `5.2.0`.**

Reasons:

- PROXIMA already deploys to Vercel in `sin1`, close to the user in Nepal.
- Vercel OIDC avoids managing a second long-lived provider credential.
- Named persistent sandboxes, snapshots, real Linux commands, file APIs, and exposed ports cover the
  planned coding-workspace needs.
- The provider can later be hidden behind the existing `CloudSandboxProvider` interface.

**E2B remains a future adapter candidate.** Its pause/resume model preserves memory as well as the
filesystem, which may be useful later for long-running interactive agents. It is not installed or
implemented in this phase.

## 4. Security and isolation model

- All provider modules import `server-only`; credentials and live handles never reach the browser.
- `POST /api/cloud-sandbox/command` requires Auth.js, rejects cross-site requests, and is rate-limited
  to 20 commands per user per minute.
- The workspace name is `proxima-<sha256(env + user id)>`; clients cannot choose another user's name.
- Commands execute as argv inside an isolated Linux MicroVM, not through a host shell.
- `cwd` and file paths are confined to `/workspace`; traversal, host paths, backslashes, and newlines
  are rejected.
- Command stdout and stderr are each bounded to 64 KiB while all provider output is still drained.
- Commands default to 30 seconds and are capped at 300 seconds.
- Files written through the adapter are limited to 1 MiB, written to a temporary file, then atomically
  renamed inside `/workspace`.
- Provider error details are logged server-side but are not returned to the browser.
- Vercel Sandbox sessions default to 30 minutes, use `sin1`, retain one snapshot for seven days, and
  expose port 3000 for a future authenticated preview.

Arbitrary commands inside a user's own VM are intentional. The isolation boundary is the cloud MicroVM
plus account ownership, not a command allowlist. Network policy, concurrency controls, and cost guards
should be reviewed before broad agent rollout.

## 5. API contract

### `POST /api/cloud-sandbox/command`

Request:

```json
{
  "cmd": "node",
  "args": ["--version"],
  "cwd": "/workspace",
  "timeoutMs": 30000
}
```

All fields except `cmd` are optional. Unknown fields are rejected.

Success:

```json
{
  "provider": "vercel",
  "result": {
    "cmd": "node",
    "args": ["--version"],
    "cwd": "/workspace",
    "exitCode": 0,
    "stdout": "v24.x\n",
    "stderr": "",
    "durationMs": 123,
    "timedOut": false,
    "truncated": false
  }
}
```

Errors:

| Status | Code                       | Meaning                                                     |
| ------ | -------------------------- | ----------------------------------------------------------- |
| 400    | `validation_error`         | Invalid command, arguments, path, timeout, or unknown field |
| 401    | `unauthorized`             | Sign-in required                                            |
| 403    | `forbidden`                | Cross-site request                                          |
| 429    | `rate_limited`             | Per-user command limit exceeded                             |
| 502    | `sandbox_execution_failed` | Provider/VM command failed; details stay in server logs     |
| 503    | `sandbox_not_configured`   | No Vercel Sandbox credentials                               |
| 503    | `sandbox_misconfigured`    | Partial access-token configuration                          |

## 6. Phase plan

### Phase A — Contracts, adapter, and narrow API (complete in code)

- [x] Pin `@vercel/sandbox@5.2.0` and `tsx@4.23.15`.
- [x] Require Node `>=22.19.0`; pin/override Zod `4.6.7`; audit reports zero vulnerabilities.
- [x] Add provider-neutral contracts and safety limits.
- [x] Add server-only OIDC/token configuration.
- [x] Add Vercel adapter with named persistence, snapshots, bounded logs, and confined file access.
- [x] Add authenticated owner-isolated command API and PostgreSQL rate limit.
- [x] Add unit, mocked-adapter, and PGlite API integration tests.

### Phase B — Genuine execution proof (blocked on credentials)

- [ ] Configure Vercel OIDC or a complete access-token set.
- [ ] Run `npm run sandbox:proof`.
- [ ] Confirm exit code 0 and a real `CLOUD_SANDBOX_PROOF` record.
- [ ] Confirm Linux, Bash/Node/npm/Python, stdout, stderr, nonzero exit code, command-created file,
      adapter-written file, SHA-256, and byte-for-byte read-back.

### Phase C — Agent integration (not started; gated on Phase B)

- Replace simulated terminal/file tools incrementally with typed cloud tools.
- Keep approval gates for destructive actions.
- Persist workspace metadata and command events in PostgreSQL.
- Add authenticated preview URLs and process/session controls.
- Add a durable worker/queue for commands that exceed a serverless request lifetime.
- Add automatic cleanup and cost quotas.

### Phase D — Additional providers (not started)

- Implement E2B behind `CloudSandboxProvider` if memory-preserving pause/resume becomes valuable.
- Add provider capability metadata and selection without leaking provider SDK types into tools.

## 7. Credential setup

### Recommended: Vercel OIDC

```bash
npx vercel link
npx vercel env pull
npm run sandbox:proof
```

`vercel env pull` writes `VERCEL_OIDC_TOKEN` to `.env.local`. On Vercel, OIDC is provided automatically.
Never prefix these values with `NEXT_PUBLIC_`.

### Alternative: Vercel access token

Set all three server-side values:

```env
VERCEL_TOKEN="..."
VERCEL_TEAM_ID="..."
VERCEL_PROJECT_ID="..."
```

`VERCEL_ORG_ID` may replace `VERCEL_TEAM_ID`. Partial configuration is rejected deliberately.

### Mobile: Vercel-hosted proof

The simplest mobile path is the deployed app itself:

1. Deploy this branch to Vercel.
2. Sign in to PROXIMA.
3. Open `/sandbox/proof` (also linked as **Cloud Proof** in the sidebar).
4. Tap **Run cloud sandbox proof**.

The route runs inside Vercel and uses the configured provider: SandboxAPI when `SANDBOXAPI_KEY` is
present, otherwise the separate Docker API when its two environment variables are present, otherwise
direct Vercel Sandbox with automatic OIDC. It is rate limited to one proof per user per hour and one
global proof every five minutes.

### SandboxAPI

PROXIMA can call the hosted [SandboxAPI](https://sandboxapi.dev/docs/) directly with a server-only key:

```env
SANDBOXAPI_KEY="sbx_..."
```

The adapter sends validated commands to `https://api.sandboxapi.dev/v1/execute` as safely quoted Bash
source. Ordinary executions are one-shot and ephemeral; callers that need durable files must include
those operations in the submitted code. The proof uses a temporary Bash session and SandboxAPI's file
upload/download endpoints so file persistence is still tested genuinely. Sessions require plan
capacity and are deleted in `finally`.

### Separate private sandbox API

The optional `proxima-sandbox-api` repository is a self-hosted Docker service. It maps each PROXIMA
workspace to a named container and persistent Docker volume, so it must run on a Docker host behind
HTTPS rather than on Vercel Functions. PROXIMA connects to it server-to-server with:

```env
SANDBOX_API_URL="https://sandbox.example.com"
SANDBOX_API_SECRET="a-32-plus-character-shared-secret"
```

When both values are present, command and proof routes use the separate API. When both are absent,
PROXIMA keeps the direct provider. Partial remote configuration is rejected. The browser never receives
either value.

The separate API combines workspace lookup and command execution in one `/api/execute` request and
exposes `/api/files/read`, `/api/files/write`, `/api/sandboxes/create`, `/api/sandboxes/stop`,
`/api/sandboxes/delete`, `/api/health`, and `/api/cloud-sandbox/command`. PROXIMA runs the genuine proof
through those normal routes; there is no `/api/proof` endpoint. Containers run as UID 1000 with no
network by default, a read-only root filesystem, dropped capabilities, 512 MiB memory, one CPU, and a
128-process limit. Delete removes both the container and its volume.

### Optional: GitHub Actions proof

The repository includes a manual workflow at `.github/workflows/sandbox-proof.yml`, so the real
proof can run without installing a terminal or Vercel CLI on a phone.

In GitHub, open **Settings → Secrets and variables → Actions** and add either:

- `SANDBOXAPI_KEY` for SandboxAPI,
- `SANDBOX_API_URL` and `SANDBOX_API_SECRET` for the separate Docker API, or
- `VERCEL_TOKEN`, `VERCEL_TEAM_ID` (or `VERCEL_ORG_ID`), and `VERCEL_PROJECT_ID` for direct Vercel
  Sandbox.

Use a Vercel access token with a long expiration, up to one year. Do not store a development
`VERCEL_OIDC_TOKEN` as the workflow credential: Vercel expires those tokens after 12 hours.

Then open **Actions → Sandbox Proof → Run workflow**. A successful run prints the real
`CLOUD_SANDBOX_PROOF={...}` record and uploads `sandbox-proof.log` as a workflow artifact.

## 8. Proof procedure

```bash
npm run sandbox:proof
```

The script:

1. Selects the configured provider and resolves credentials before importing the direct SDK or making
   a network request.
2. Creates a uniquely named proof workspace or temporary SandboxAPI session; either is always deleted
   afterward.
3. Runs `uname -a`, `bash --version`, `node --version`, `npm --version`, and `python3 --version`.
4. Runs a command that writes distinct stdout and stderr and exits with code 7.
5. Creates one file with a real Linux command and another through the provider file API.
6. Reads both files back, checks byte equality, and records SHA-256 hashes.
7. Prints `CLOUD_SANDBOX_PROOF={...}` and deletes the proof workspace or session.

Without credentials it must exit nonzero and print one of:

```text
CLOUD_SANDBOX_PROOF_NOT_CONFIGURED: ...
CLOUD_SANDBOX_PROOF_MISCONFIGURED: ...
```

A successful proof is valid only when it contains a real Vercel sandbox name and real command output.
Mocked adapter tests are useful regressions, but they are **not** execution proof.

## 9. Verification

Focused cloud-sandbox tests:

```bash
npx vitest run \
  src/test/cloud/sandbox-unit.test.ts \
  src/test/cloud/vercel-sandbox.test.ts \
  src/test/api/cloud-sandbox-api.test.ts \
  src/test/api/cloud-sandbox-proof-api.test.ts \
  src/test/cloud/remote-sandbox.test.ts
```

Current focused result: **35/35 tests pass** covering credential resolution, path confinement, output
bounds, request validation, adapter behavior, the separate API client, authentication, CSRF, owner
isolation, provider errors, the Vercel-hosted proof route, and rate limiting.

Post-change full gate result:

```text
npm run lint          PASS (0 errors, 0 warnings)
npm run typecheck     PASS
npm run check         PASS
  ESLint              PASS
  TypeScript          PASS
  Vitest              82/82 files, 695/695 tests
  Next.js production  PASS; /api/cloud-sandbox/command and /api/cloud-sandbox/proof included
  Bundle budgets      12/12 pages pass
npm audit --json      0 vulnerabilities (906 dependencies inspected)
npm ls zod --all      all resolve to overridden/deduped 4.6.7
npm run sandbox:proof exits 1 with CLOUD_SANDBOX_PROOF_NOT_CONFIGURED
```

The full gate is also recorded in
[`PROXIMA_UPGRADE_PROGRESS.md`](./PROXIMA_UPGRADE_PROGRESS.md). This does not change the Phase B gate:
the real cloud execution proof is still unproven until credentials are supplied.

## 10. Explicit non-goals for this phase

- No claim that a real cloud VM has run until Phase B passes.
- No agent/tool integration yet.
- No replacement of the existing browser demo UI yet.
- No new PostgreSQL workspace/event tables yet.
- No durable background worker yet.
- No E2B implementation yet.
- No production credentials committed to the repository.
