# ProximaLinuxRealShell

Real Linux shell engine connected to Proxima's chat commands, `/sandbox` terminal, and Agent mode GitHub repository workspaces.

- **No simulation**: executes real `bash`, `git`, `node`, `npm`, `python3`, etc. via `child_process.spawn`.
- **Workspace isolation**: each user and GitHub repository gets its own `/workspace` directory on disk with strict path and symlink confinement.
- **No leaked secrets**: host environment secrets (`AUTH_SECRET`, `DATABASE_URL`, AI keys, OAuth secrets) are never passed to spawned commands. Per-command GitHub tokens are injected only in `GIT_CONFIG_*` environment variables and redacted from output.
- **Bounded & cancellable**: 64 KiB stdout/stderr caps, 1 MiB file caps, atomic temp-file writes, and process-group timeout termination.

## Option 0 — The whole app in Docker with the shell built in (recommended)

Proxima owns her shell: run the entire app on any Linux machine (or a small VPS)
and the shell runs inside the app itself — no separate server, no APIs.

```bash
cp .env.example .env   # add AUTH_SECRET, NVIDIA_API_KEY, auth keys...
docker compose up -d --build
```

`docker-compose.yml` sets `PROXIMA_LOCAL_SHELL=true`, `PROXIMA_LOCAL_SHELL_ROOT=/data/proxima-shell`
(persistent volume), and Postgres. Workspaces persist across restarts; shell
commands are executed by Proxima directly, with zero external services.

## Option 1 — Connect directly (self-hosted / local Linux)

Add to `.env.local` (or your server environment):

```env
PROXIMA_LOCAL_SHELL="true"
# Optional: custom directory for isolated user/repo workspaces
# PROXIMA_LOCAL_SHELL_ROOT="/var/lib/proxima-shell"
```

When enabled, Proxima automatically routes:
- Chat `<proxima_cmd>` and `/cmd` commands (`/api/cloud-sandbox/command`)
- `/sandbox` real Linux terminal (`/api/cloud-sandbox/shell`)
- Agent mode GitHub repository clone, inspect, read, write, test, commit, and push (`/api/repository-agent`)

through `Shell/ProximaLinuxRealShell`.

## Option 2 — Run as a remote HTTPS sandbox API (for Vercel deployments)

Vercel serverless functions are ephemeral and should not run a host local shell. Run `server.mjs` inside a Docker container or Linux VPS behind HTTPS:

```bash
export SANDBOX_API_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
export PROXIMA_LOCAL_SHELL_ROOT="/var/lib/proxima-shell"
export PORT=8787
node Shell/ProximaLinuxRealShell/server.mjs
```

Then configure Proxima (on Vercel or locally):

```env
SANDBOX_API_URL="https://your-shell-host.example"
SANDBOX_API_SECRET="<same-secret>"
```

## Isolation boundaries

Each command uses a user, mount, PID, and network namespace with a read-only host
root and a private `/tmp`. The workspace is the only persistent writable bind.
Networking is isolated by default; a dedicated host operator can explicitly set
`PROXIMA_LOCAL_SHELL_NETWORK=1` (or `PROXIMA_SHELL_NETWORK=1` for `server.mjs`)
to share the host network for approved external commands. This opt-in weakens
network isolation and should only be used on a trusted dedicated host.

`/dev/null`, `/dev/zero`, `/dev/full`, `/dev/random`, `/dev/urandom`, `/dev/tty`,
and `/dev/ptmx` are exposed through the namespace setup; `/dev/null` uses an
inherited descriptor through procfs. The local launcher does not claim a
seccomp or complete cloud-provider security boundary. For multi-user production
hosting, prefer **Vercel Sandbox** or run `server.mjs` inside a dedicated
container/VM with resource limits, non-root execution, and an appropriate
seccomp/device policy.

GitHub credentials use a separate server-only `trustedEnv` channel containing
only the fixed GitHub header and commit identity. Browser/tool environment
variables cannot set `GIT_*`, and credentials are redacted from command output.
