<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# Administration

PROXIMA has a **dedicated administrator area**, separate from regular
accounts. This document explains how to provision the admin, sign in, and
what the security model guarantees.

---

## 1. The designated administrator

| | |
|---|---|
| Address | `sujanlabsproximallm@admin.login` |
| Sign-in page | `/admin/login` (its own form, its own password) |
| Dashboard | `/admin` (accounts, roles, platform totals) |
| Where the address lives | `src/lib/admin/config.ts` — **server-only**, never shipped to the browser |

The address identifies *which account is intended to be the admin*. It does
**not** replace authentication: sign-in still requires the account's
password, verified against a scrypt hash stored in the database.

## 2. Provisioning (initial setup / password rotation)

Run from the project root with `DATABASE_URL` set (see `docs/ACCOUNTS.md`):

```bash
npm run admin:provision                # prompts for a password (min 12 chars)
npm run admin:provision -- --generate  # generates a strong password, prints it once
```

The script (`scripts/provision-admin.ts`):

1. creates the account with `role = ADMIN`, or updates the existing row
   (role → `ADMIN`, password rotated) if it already exists;
2. stores only a **scrypt hash** (`scrypt:N:salt:hash`, verified with
   `timingSafeEqual`) — plaintext is never written or logged;
3. never signs anyone in and never touches any other account.

There is **no hardcoded password** anywhere in the repository and **no
automatic login**. If you lose the password, run the script again to rotate
it.

## 3. Signing in

- `/admin/login` is excluded from the protected-path check so the form can
  load, but every page under `/admin` (except the form) requires an
  authenticated **ADMIN** session.
- The form posts to a server action (`src/app/admin/login/actions.ts`) which:
  - rate-limits by IP (5 attempts / 5 minutes),
  - calls Auth.js `signIn("admin", …)` with the Credentials provider that
    exists **only in the full server config** (`src/auth.ts`),
  - on failure returns one generic message — *“Invalid administrator
    credentials.”* — whether the address, the role, or the password was
    wrong (no account enumeration),
  - on success redirects to the requested admin page (same-origin path
    only, via `safeCallbackUrl`).
- Regular users keep using `/login` (Google). The admin
  credentials provider is invisible there.

## 4. What is checked, and where

| Layer | Check |
|---|---|
| Credentials provider (`src/lib/admin/authorize.ts`) | address matches **and** row has `role = ADMIN` **and** scrypt password verifies |
| Page guard (`requireAdmin` → `/admin`, `/sandbox`) | session exists → database says `role = ADMIN`, else redirect |
| API guard (`requireApiAdmin` → `/api/admin/*`) | same database check per request; 401 (no session) / 403 (not admin) |
| Session | Auth.js JWT cookie (30 days, `httpOnly`, `sameSite=lax`, `secure` in production); the JWT carries only the user id — **the role is re-read from the database on every check**, so demoting an admin takes effect immediately |
| Mutations | same-origin assert + per-action rate limits |

`Profile.isAdmin` (shown as the sidebar **Admin** link) is computed
server-side from the database role of the *signed-in* account. It is a UI
convenience only — it grants nothing; every admin page and API re-verifies.

## 5. What an admin can do

- **Dashboard** (`/admin`): account list with roles, join dates and chat
  counts; platform totals (accounts, admins, chats, messages).
- **Roles**: promote `USER → ADMIN` or demote `ADMIN → USER`. You cannot
  change your own role, and you cannot demote the last remaining admin.
- **Delete accounts**: with a confirmation step. You cannot delete your own
  account or the last admin. Chats/skills/messages cascade per the schema.
- **Rotate your own password** (`POST /api/admin/password`):
  requires the current password, enforces the 12-character minimum,
  re-hashes with scrypt.
- **Sign out**: returns to `/admin/login`.

## 6. Key dashboard — `/admin/adminkey`

A second, lightweight **read-only overview** that does not need the
designated admin account: platform totals (accounts, admins, chats,
messages, pictures by source, memories) plus the most recent accounts,
chats and pictures.

- **Gate**: the server environment variable `ADMIN_KEY` (≥ 16 characters;
  generate a long random value, never commit it). Until it is set, the page
  shows setup instructions and no data.
- **Unlock**: the key is verified server-side in constant time and
  rate-limited per IP (5 attempts / 5 minutes). On success an `httpOnly`
  cookie scoped to `/admin/adminkey` holds only an HMAC-signed expiry token
  (12 hours) — never the key itself. Rotating `ADMIN_KEY` invalidates all
  outstanding tokens. **Lock** clears the cookie.
- **Also accepted**: an existing administrator session (from `/admin/login`)
  opens the same page without a key.
- **Read-only**: mutations (promote/demote/delete) stay in the full
  `/admin` dashboard, whose APIs require the administrator session itself.
- The route is excluded from the protected-path redirect (like
  `/admin/login`) so the key form is reachable while signed out; the page
  itself renders no data until the key cookie or an admin session verifies.

## 7. Endpoints (all behind `requireApiAdmin`)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/stats` | counters: users, admins, conversations, messages |
| GET | `/api/admin/users` | accounts with role + activity |
| PATCH | `/api/admin/users/[id]` | change role (`{ role: "USER" \| "ADMIN" }`) |
| DELETE | `/api/admin/users/[id]` | delete an account |
| POST | `/api/admin/password` | change own password (current + next) |

Every route re-reads the role from the database; the proxy (`src/proxy.ts`)
additionally requires a session for `/admin/**` and redirects guests to
`/admin/login`.

## 7. Security rules this implementation follows

- No admin credentials, secrets, or authorization logic in client code.
- No hardcoded password; no automatic login; the email alone never grants
  anything.
- The admin role is assigned only by the provisioning script (server-side),
  never by anything the browser sends.
- Generic failure messages; rate-limited sign-in; constant-time password
  comparison.
- `/admin/login` is `noindex`.

## 8. Files

```
src/lib/admin/config.ts      server-only: designated address + isAdminEmail()
src/lib/admin/password.ts    scrypt hash/verify + strength rules
src/lib/admin/authorize.ts   authenticateAdmin() — used by the Credentials provider
src/lib/admin/guard.ts       requireAdmin() (pages) / requireApiAdmin() (APIs)
src/app/admin/login/         sign-in page + server action + form
src/app/admin/               dashboard page + sign-out action
src/app/api/admin/*          stats, users (list/patch/delete), password
src/components/admin/        dashboard UI
scripts/provision-admin.ts   npm run admin:provision
prisma/migrations/20261219000000_admin_role/   UserRole enum + passwordHash
```

See also: `docs/ACCOUNTS.md` (regular sign-in), `docs/SECURITY.md` if present.
