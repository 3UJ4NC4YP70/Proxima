# Proxima Refinement Plan — from AI-generated to human-designed

> Audit-first refactor. All functionality preserved; no new dependencies; API contracts unchanged.
> Master prompt requirements are numbered (1)–(15) in the brief; this plan maps work to them.

## Phase 0 — Audit (complete)

Findings that drive the work:

| # | Finding | Where |
|---|---------|-------|
| A1 | Glassmorphism everywhere: 8 `glass-*` utilities with backdrop-blur + specular reflections, used in ~30 components | `src/app/globals.css` |
| A2 | Glow system: `shadow-glow*`, `text-glow`, `proxima-*-glow`, `logo-glow` on buttons, dialogs, headers, hero | `globals.css`, `ui/button.tsx`, `ui/dialog.tsx`, headers |
| A3 | Purple-blue default: accent `#9b8cff` (dark) / `#6d28d9` (light), violet Prism keywords, violet thinking-label sweep | `globals.css`, `theme/palettes.ts`, chat components |
| A4 | Typography: Montserrat 900 for body copy (`.markdown`, `.message-text`, buttons `font-extrabold`, oversized `font-black` headings) | `globals.css` + components |
| A5 | Fake terminal: ASCII banner seed, `[✔ LOADED]` seed entries, fake "Proxima Build Dashboard" console statuses; real `exitCode`/`cwd` from the execution engine are ignored by the UI | `sandbox-workspace.tsx` |
| A6 | No admin system at all: no `role`, no credentials provider, no `/admin` routes | `prisma/schema.prisma`, `src/auth.ts` |
| A7 | Dead styles: `.ai-mesh`, `.noise-layer`, `.spotlight` (CSS + listener) unused by any component; `text-danger` used but no `danger` token defined | `globals.css`, `landing-effects.tsx` |
| A8 | Auth gap: `/sandbox` missing from proxy matcher; `sandbox/page.tsx` skips `requireUser` (only `/sandbox/proof` protected) | `proxy.ts`, `app/sandbox/page.tsx` |
| A9 | Decorative motion: hero particles, logo `animate-pulse`, `animate-ping` live dots, glow transitions | landing + chat components |
| A10 | Test baseline: 693/696 pass; 3 pre-existing failures (setup-check ×2 env assumption, chain `fallback:complete` vs `render:complete`) | `src/**` tests |

## Phase 1 — Design foundation (req 1, 2, 3, 9) — REVERTED (2026-12-19, user directive)

> **User directive (2026-12-19): "Keep the ui effects, ui design, and all ui
> related, shadow, glass effect, normal like before."** All Phase 1 visual work
> (colour system, de-glass, de-glow, typography, radii, motion) was reverted to
> the original base (`083d165`) look — original themes, glass with
> backdrop-filter, glow tokens, typography and radii restored. The only
> deliberate CSS addition kept is `.term-cursor` / `@keyframes term-blink` for
> the new terminal (Phase 2, which the user explicitly kept). Functional work
> (admin system, auth/proxy, test fixes) is unaffected. The plan items below are
> retained as historical record of what was tried and reverted.

1. **Colour system**: distinctive ember/amber primary (Proxima Centauri = red dwarf; avoids AI purple-blue):
   - dark accent `#f0a35e`-range on graphite `#0d0f11` (neutral, not blue-black); light accent `#b45309` (AA on white).
   - Keep emerald success, add proper `danger` token (currently missing), blue info.
   - Both `globals.css` fallback tokens and `palettes.ts` defaults (`proxima` dark, `daylight` light) updated; `palettes.test` only asserts contrast, so safe.
2. **De-glass**: redefine all `glass-*` utilities as matte solid surfaces (hairline border + subtle shadow), no backdrop-filter, no reflections. Single-point change across ~30 files.
3. **De-glow**: `--shadow-glow*` → subtle elevation; remove `text-glow`/`proxima-*-glow` usages; dialog backdrop blur → plain dim.
4. **Typography**: Montserrat stays (brand), weights 900 → 400 body / 700–800 headings; buttons `font-extrabold` → `font-semibold`; label tracking reduced; `.markdown`/`.message-text` font-weight 900 → 400; code weight 700 → 400.
5. **Radii/consistency**: keep rounded scale but drop the most oversized (3xl → 2xl) on repeated cards/dialogs; consistent control heights.
6. **Motion**: remove hero particles, logo pulse, ping dots → restrained transitions; keep user-toggleable chat particles (a feature).
7. **Dead code**: remove `.ai-mesh`, `.noise-layer`, `.spotlight` CSS + listener; add `danger` token.

## Phase 2 — Terminal rewrite, high priority (req 4, 5)

`sandbox-workspace.tsx` bottom panel → real developer terminal:

- Monospace, theme-consistent terminal surface (dark inset panel).
- Full prompt `proxima@sandbox:cwd$`, blinking block cursor, native caret when typing.
- History (ArrowUp/Down), Tab completion — engine already exists in `command-prompt.ts`, reused as-is.
- stdout vs stderr styling (white vs red), real **exit codes** (`exit N`, red when non-zero), duration.
- Real seed state: empty terminal with a one-line hint — remove ASCII banner, `[✔ LOADED]` seeds, fake Build Dashboard, quick-command chips → real `help`/`clear`.
- Toolbar: copy output, clear, session indicator; resizable bottom panel (drag handle, min/max clamp).
- Connected to the real execution backend (`executeCommandLine` — the actual sandbox engine behind chat `run_command`); UI stops ignoring `result.exitCode` / `result.cwd`.
- Console tab: keep real iframe logs; remove fake dashboard statuses → real empty state.

## Phase 3 — Admin system (req 15) — DONE (2026-12-19)
> Implemented: credentials provider (`admin`) in src/auth.ts, server-only
> ADMIN_EMAIL config, scrypt password helpers, requireAdmin/requireApiAdmin
> guards, /admin/login + /admin pages, /api/admin/* (stats, users list,
> role PATCH, delete, password), proxy /admin+/sandbox matchers with
> /admin/login exempt, Profile.isAdmin (sidebar Admin link),
> scripts/provision-admin.ts (`npm run admin:provision`), docs/ADMIN.md,
> 44 new tests. A8 sandbox gap fixed (requireUser + matcher). NOTE: JWT
> does NOT carry the role — guards re-read role from DB every request
> (deliberate: demotions take effect immediately, cookie can't go stale).

- **Schema**: `User.role UserRole @default(USER)` + `passwordHash String?`; migration `20261219000000_admin_role`.
- **Server-only config**: `src/lib/admin/config.ts` with `ADMIN_EMAIL = "sujanlabsproximallm@admin.login"` (never imported client-side).
- **Password hashing**: `src/lib/admin/password.ts` — `node:crypto` scrypt (N=16384, 32-byte salt, timingSafeEqual), format `scrypt:N:salt:hash`. No new deps.
- **Auth**: Credentials provider added in `auth.ts` (full instance only; `auth.config` stays light):
  - `authorize`: case-insensitive email match against `ADMIN_EMAIL` **and** DB row `role === "ADMIN"` **and** scrypt verify → else `null`.
  - Role assigned server-side at provisioning/sign-in — never from frontend email comparison.
  - JWT callback carries `token.role`; `session.user.role` typed.
- **Routes**:
  - `/admin/login` — dedicated email+password form → server action `signIn("credentials")`; excluded from auth redirect loop.
  - `/admin` — `requireAdmin()` page: stats, user list (read), change-password, sign-out.
  - `/api/admin/users` GET, `/api/admin/users/[id]` PATCH (role), `/api/admin/stats` — all `requireAdmin()` → 401 unauthenticated / 403 non-admin.
- **Proxy**: add `/admin/:path*` to matcher + protection (with `/admin/login` exempt from redirect).
- **Provisioning**: `scripts/provision-admin.ts` + `npm run admin:provision` — creates/updates admin row with role + scrypt hash from prompt/env; prints password once; never hardcoded in source.
- **Docs**: `docs/ADMIN.md` (provisioning, login, session notes).
- **Tests**: scrypt hash/verify, `requireAdmin` guard (401/403/allow), credentials authorize logic.
- **Security gap fix (A8)**: protect `/sandbox` in proxy + `requireUser` in page; keep `/sandbox/proof` public.

## Phase 4 — Surface restyle (req 6, 7, 8, 10, 11) — REVERTED (2026-12-19, user directive)

> **Reverted together with Phase 1** per the user's directive to restore the
> original UI ("normal like before"). Chat/sidebar/settings/landing/login
> surface changes were all restored to base `083d165`. What remains from this
> phase's audit: the admin danger-token workaround (base has no `--color-danger`,
> so admin UI uses red-500 utilities) and the sidebar Admin nav link
> (re-applied on top of the restored base sidebar). No-behavior-change
> guarantees (settings tabs, menus, hit targets) still hold.

> Verified this session (pre-revert record): chat error banner (rounded-2xl, red tint, no glow),
> thinking indicator (solid accent dot breathe, no orb glow/sweep), mode badges
> restrained, settings radii consistent (cards 2xl / controls xl), all
> glass-* utilities matte (zero backdrop-filter in globals; the one
> backdrop-blur-sm in the new admin header replaced with solid + elevation),
> no negative margins / 100vw overflow / fixed-width traps found in a static
> scan (dropdowns clamp with calc(100vw-1.5rem); wide tables sit in
> overflow-x-auto). Browser viewports 360/390/768/1280 NOT machine-verifiable
> in this sandbox (no browser; playwright CDN blocked) — run manually in QA.

- **Chat**: user bubbles — remove glow + font-black + 3xl radius; assistant labels restrained; thinking indicator de-glowed (no violet sweep/orb glow); TerminalToolCard/code-block blur → solid; message menus/action buttons keep hit targets; error banner restyle.
- **Sidebar**: glass → matte, active states clear, New Chat button de-glowed, profile card consistent.
- **Settings**: section cards consistent radii/borders, headers weight fix, no behavior change (nav/profile/theme/provider/model/privacy/usage all kept; dialog tabs kept — no bottom-sheets exist to replace).
- **Login/landing**: hero glow removed, heading weight fixed, glass header → solid, particles removed, footer/CTA consistent.
- **Responsiveness**: verify 360/390/768/1280 — no horizontal overflow; sandbox mobile tabs keep working; terminal panel mobile layout.

## Phase 5 — QA (req 12, 13) — IN PROGRESS

- `npm run lint` → `npm run typecheck` → `npm test` → `npm run build` (bundle budgets noted in WEB-DESIGN-AUDIT).
- [x] Fix 3 pre-existing test failures properly — DONE 2026-12-19:
  chain.test expected `render:complete` but the fallback provider logs
  `fallback:complete` (stale expectation → corrected);
  setup-check.test: (a) missing NVIDIA_API_KEY in fixture env, (b) AI mock
  returned `{reply}` JSON but the OpenAI SDK speaks SSE — now returns a
  proper `text/event-stream` completion, (c) fetch spy is installed ONCE per
  file because the OpenAI client captures `globalThis.fetch` at construction,
  (d) file runs under `@vitest-environment node` (server code; jsdom broke
  the SDK). Full suite now **740/740 green**.
- [x] `npm run check` (lint + typegen + tsc + 740 tests + build + bundle
  budgets) passes end-to-end, exit 0, after all Phase 3/4/5 edits.
- [x] Dev server smoke (guest paths, no .env.local in sandbox): `/admin/login`
  200 + noindex, `/admin` → 302 `/admin/login?callbackUrl=…`, `/api/admin/*`
  → 401 JSON, `/sandbox` → 302 `/login`, `/api/auth/providers` lists the
  `admin` credentials provider, `/api/auth/session` 200 with AUTH_SECRET.
  NOT machine-verified here: real admin sign-in end-to-end (no DATABASE_URL
  / Postgres in sandbox), role toggle/delete/password-change against a live
  DB, browser viewports 360/390/768/1280 — must be run in QA with env.

## Explicit non-goals

- No new npm dependencies.
- No API contract changes; existing routes keep request/response shapes.
- No rewrite of `command-prompt.ts` execution engine, chat streaming, or theme derivation logic.
- Chat particles + composer vibes stay (user-facing features with toggles).
