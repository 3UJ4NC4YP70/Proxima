<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# PROXIMA Agent Implementation — Cloud Sandbox Upgrade

Updated: **2026-12-26**

## 1. Status and hard gate

PROXIMA uses `Shell/ProximaLinuxRealShell` for real Bash execution and persistent workspaces. The
hosted execution provider and its direct API credential have been removed. Agent and chat shell
commands use the authenticated, owner-isolated command API and never substitute simulated output.

The implementation includes:

- SDK-independent contracts in `src/lib/cloud/sandbox/types.ts`.
- Local and remote `ProximaLinuxRealShell` providers, plus an explicitly labeled direct Vercel fallback.
- An authenticated, owner-isolated command API at `POST /api/cloud-sandbox/command`.
- Bounded command output, command timeouts, workspace path confinement, and file-size limits.
- Unit, adapter, API integration, real-Linux, and HTTP-adapter tests.
- A credential-gated proof command at `npm run sandbox:proof`.

**Local real-Linux and authenticated HTTP own-shell proofs have passed.** The deployed own-shell proof
has not: it still requires a persistent Linux host behind HTTPS and authenticated durable execution on
that host. A local proof or a direct Vercel proof does not satisfy that deployment requirement.

## 2. Architecture

```text
Browser / agent tool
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
  - derives an opaque workspace name from user id + deployment environment
  - never accepts a client-supplied workspace name
             |
             v
CloudSandboxProvider (provider-neutral interface)
             |
             +--> ProximaLinuxRealShellProvider (local Linux host)
             +--> RemoteSandboxProvider (ProximaLinuxRealShell HTTPS server)
             +--> VercelSandboxProvider (explicit direct fallback)
             |
             v
Real Linux Bash with persistent /workspace files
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
| Project files, installed packages, processes, workspace filesystem | Selected Linux host or explicit Vercel fallback |
| Ephemeral process memory                                         | The running VM only; not durable across sessions |

The current command endpoint derives its workspace name deterministically and does not yet persist a
workspace row. PostgreSQL metadata/event tables are a later phase, after the real execution proof.

## 3. Provider decision

**Primary provider: Proxima's own `ProximaLinuxRealShell`.**

Provider selection is explicit and deterministic:

1. `PROXIMA_LOCAL_SHELL=true` selects the in-process engine on a dedicated Linux host or Docker
   container. Vercel serverless rejects this option.
2. `SANDBOX_API_URL` plus `SANDBOX_API_SECRET` selects Proxima's own `server.mjs` HTTPS server on a
   persistent Linux host.
3. Direct Vercel Sandbox is used only when neither own-shell option is configured. Its proof verifies
   only that fallback.

Partial remote or access-token configuration is rejected rather than silently selecting another
provider. Local execution is never enabled implicitly by CI or the proof command.

## 4. Security and isolation model

- All provider modules import `server-only`; credentials and live handles never reach the browser.
- `POST /api/cloud-sandbox/command` requires Auth.js, rejects cross-site requests, and is rate-limited
  to 20 commands per user per minute.
- The workspace name is `proxima-<sha256(env + user id)>`; clients cannot choose another user's name.
- Commands execute as real Bash argv in the selected Linux provider, never as simulated output.
- `cwd` and file paths are confined to `/workspace`; traversal, host paths, backslashes, and newlines
  are rejected.
- Command stdout and stderr are each bounded to 64 KiB while all provider output is still drained.
- Commands default to 30 seconds and are capped at 300 seconds.
- Files written through the adapter are limited to 1 MiB, written to a temporary file, then atomically
  renamed inside `/workspace`.
- Provider error details are logged server-side but are not returned to the browser.
- The own-shell server requires a bearer secret of at least 16 characters and binds to `0.0.0.0` for
  deployment behind HTTPS. Its workspace root must be persistent storage.
- Direct Vercel Sandbox uses its SDK's named persistent workspaces and OIDC/token authentication.

Arbitrary commands inside a user's own workspace are intentional. The isolation boundary is the Linux
provider plus account ownership, not a command allowlist. Network policy, concurrency controls, host
patching, and cost guards should be reviewed before broad agent rollout.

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
  "provider": "proxima-linux-real-shell",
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
| 503    | `sandbox_not_configured`   | No durable real Linux shell configured                     |
| 503    | `sandbox_misconfigured`    | Partial remote-shell or access-token configuration         |

## 6. Implementation and verification status

Completed in code:

- [x] Provider-neutral contracts, safety limits, and server-only configuration.
- [x] Local and remote `ProximaLinuxRealShell` adapters with persistent workspaces.
- [x] Authenticated owner-isolated command API and PostgreSQL rate limit.
- [x] Agent/chat integration with explicit failures instead of simulated output.
- [x] Unit, mocked-adapter, API integration, real-Linux, and HTTP-adapter tests.
- [x] Real local own-shell proof and authenticated own-shell HTTP proof.

Still required for the requested deployed proof:

- [ ] Deploy `server.mjs` on a persistent Linux host behind HTTPS.
- [ ] Configure the Vercel app with that host's `SANDBOX_API_URL` and `SANDBOX_API_SECRET`.
- [ ] Run authenticated commands through the deployed app and verify durable file read-back after a
      separate request and host restart.

## 7. Credential setup

### Proxima's own remote Linux shell

`Shell/ProximaLinuxRealShell/server.mjs` is Proxima's own self-hosted Linux shell service. Deploy it on
a persistent Docker host or Linux VPS behind HTTPS, then configure PROXIMA server-side with:

```env
SANDBOX_API_URL="https://your-shell-host.example"
SANDBOX_API_SECRET="a-32-plus-character-shared-secret"
```

When both values are present, command and proof routes use Proxima's own remote shell. Partial remote
configuration is rejected. The browser never receives either value.

The own-shell API combines workspace lookup and command execution in one `/api/execute` request and
exposes `/api/files/read`, `/api/files/write`, `/api/sandboxes/create`, `/api/sandboxes/stop`,
`/api/sandboxes/delete`, and `/health`. PROXIMA runs the genuine proof through those normal routes;
there is no `/api/proof` endpoint. Workspaces are persistent directories on the Linux host. Command
isolation, namespace limits, and networking are described in `Shell/ProximaLinuxRealShell/README.md`.
Delete removes the workspace directory.

### Direct Vercel Sandbox fallback

If neither own-shell option is configured, direct Vercel Sandbox can be enabled with OIDC:

```bash
npx vercel link
npx vercel env pull
npm run sandbox:proof
```

`vercel env pull` writes `VERCEL_OIDC_TOKEN` to `.env.local`. On Vercel, OIDC is provided automatically.
For another host, set all three access-token values instead:

```env
VERCEL_TOKEN="..."
VERCEL_TEAM_ID="..."
VERCEL_PROJECT_ID="..."
```

`VERCEL_ORG_ID` may replace `VERCEL_TEAM_ID`. Partial configuration is rejected deliberately. Never
prefix credentials with `NEXT_PUBLIC_`. A direct Vercel proof verifies only this fallback.

### Mobile: deployed proof

After deploying the selected provider, sign in to PROXIMA, open `/sandbox/proof`, and tap **Run cloud
sandbox proof**. The route is rate limited to one proof per user per hour and one global proof every
five minutes. For the requested own-shell deployment, also verify durable commands and files directly
against the persistent Linux host.

### Optional: GitHub Actions proof

The repository includes a manual workflow at `.github/workflows/sandbox-proof.yml`, so the real
proof can run without installing a terminal or Vercel CLI on a phone.

In GitHub, open **Settings → Secrets and variables → Actions** and add either:

- `SANDBOX_API_URL` and `SANDBOX_API_SECRET` for Proxima's own remote Linux shell, or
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
2. Creates a uniquely named proof workspace; it is always deleted
   afterward.
3. Runs `uname -a`, `bash --version`, `node --version`, `npm --version`, and `python3 --version`.
4. Runs a command that writes distinct stdout and stderr and exits with code 7.
5. Creates one file with a real Linux command and another through the provider file API.
6. Reads both files back, checks byte equality, and records SHA-256 hashes.
7. Prints `CLOUD_SANDBOX_PROOF={...}` and deletes the proof workspace.

Without credentials it must exit nonzero and print one of:

```text
CLOUD_SANDBOX_PROOF_NOT_CONFIGURED: ...
CLOUD_SANDBOX_PROOF_MISCONFIGURED: ...
```

A successful proof must identify the selected provider and contain real Linux command output. Mocked
adapter tests are useful regressions, but they are **not** execution proof. A local or direct-Vercel
proof does not prove a deployed Proxima own-shell server; that requires authenticated HTTPS execution
and durable file read-back on the persistent Linux host.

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

Run the complete automated gate and the selected-provider proof separately:

```bash
npm run check
npm run sandbox:proof
```

## 10. Deployment verification boundary

- Unit and mocked-adapter tests do not prove remote execution.
- A local `ProximaLinuxRealShell` proof verifies only that Linux host and its persistent directories.
- A direct Vercel proof verifies only the explicit Vercel fallback, not Proxima's own shell.
- Verifying the deployed own-shell provider requires authenticated HTTPS commands, a nonzero exit
  code, and durable file read-back on its persistent Linux host.
- No production credentials or simulated command output may be used as a substitute for that proof.
