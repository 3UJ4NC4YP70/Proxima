# PROXIMA — Product Overhaul & Premium Glass UI Progress

> Persistent architecture audit, implementation checklist, and verification log.
> Updated after every completed batch so work resumes cleanly from the last verified checkpoint.

## 1. Verified Technology Stack (Inspected from Source)
- **Framework:** Next.js `16.4.6` (App Router + Turbopack + `src/proxy.ts`), React `19.3.0`, TypeScript `5`
- **Styling & Motion:** Tailwind CSS `4.3.3`, Motion `14.14.0`, Phosphor Icons `2.1.10`, Lenis `1.3.27`
- **Database:** Prisma `7.10.1` + Neon PostgreSQL (`@prisma/adapter-neon` / `@prisma/adapter-pg`), 6 safe additive migrations
- **Auth:** Auth.js v5 (`next-auth@5.0.0-beta.32`) with JWT sessions & server-side `requireUser()` / `requireApiUserId()`
- **AI & Voice:** NVIDIA / OpenRouter / Render provider chain (`src/lib/ai/providers/`), SSE streaming (`/api/chat`), resumable multi-file coding checkpoints (`src/lib/ai/coding-task.ts`), Edge TTS / OpenAI speech (`/api/speech`)
- **Testing:** Vitest `5.1.1`, Testing Library, PGlite DB integration tests, bundle budget checker (`scripts/check-bundle.mjs`)

---

## 2. Complete Codebase Audit Findings

### Critical
- *None blocking production.* Security & ownership audit confirmed:
  - `/api/sessions/[id]`, `/api/memory/[id]`, `/api/images/[id]`, `/api/export`, `/api/skills` all enforce `requireApiUserId()`, strict `userId` scoping (`404` on foreign IDs), `assertSameOrigin()`, Zod validation, and DB-backed rate limits.
  - `prisma/schema.prisma` has `onDelete: Cascade` on all foreign keys and composite indexes for every primary read path (`[userId, updatedAt(sort: Desc)]`, `[conversationId, createdAt]`, `[userId, createdAt]`, `[userId, enabled]`).
  - `public/sw.js` safely caches only `/offline.html` for navigation fallbacks (never caches `/api/*` or Next.js chunks).

### High
1. **Mobile 3-Line Menu UX (`src/components/chat/sidebar.tsx`)** — Previously opened as a bottom-anchored sheet (`bottom-0 rounded-t-3xl`) mixing settings & history, without search or date grouping. **Fix:** Replace with a left-side sliding navigation drawer (`inset-y-0 left-0`, swipe-left dismiss, body scroll lock) + searchable chat history grouped by date (`Today`, `Yesterday`, `Previous 7 Days`, `Previous 30 Days`, `Older`).
2. **Fragmented Glass Surfaces (`src/app/globals.css`, `src/components/ui/*`)** — `.glass` and `.glass-solid` existed without unified layered glass tokens (specular top highlights, optical reflections, elevated dialogs/dropdowns/inputs/pills, or accent-tinted adaptation). **Fix:** Establish cohesive CSS custom properties (`--glass-*`), utilities (`.glass-panel`, `.glass-card`, `.glass-dialog`, `.glass-dropdown`, `.glass-nav`, `.glass-input`, `.glass-pill`, `.glass-button`), reusable `<Glass*>` primitives (`src/components/ui/glass.tsx`), and `.agents/skills/premium-glass-ui/SKILL.md`.
3. **Autonomous Multi-Step Agent Foundation (`src/lib/ai/agent/`)** — Resumable multi-file coding existed (`coding-task.ts` + `Message.generationProgress`), but lacked a generalized **Plan → Act → Observe → Evaluate → Continue → Verify** agent architecture with Zod-validated tool registry, approval policies, and native/fallback tool calling. **Fix:** Implement typed agent architecture, safe tool registry, checkpoint state machine, and unit tests.

### Medium
4. **Unified In-App Settings & Dedicated Studio Route** — *(Completed in PR #53)*: Tabbed `SettingsDialog` (General / Memory / Skills), collapsible desktop sidebar (`⌘B`), header `Search ⌘K` button, dedicated `/studio` route, route error/loading boundaries for `/skills`, `/settings/memory`, `/studio`, and removed duplicate `agent/` folder.
5. **Media Theme Performance & Device Matching** — *(Completed in PRs #51 & #52)*: Decoupled video-only `.mp4` + standalone `.m4a` Web Audio low-pass graph (preserving 460 Hz Settings muffling), zero-lag mobile Animated WebP loops, uncropped Crimson Velvet, and portrait-for-mobile / landscape-for-PC theme partitioning.
6. **Consistent Glass Polish Across All Views** — Apply the new glass tokens across dialogs, header, menus, composer, message cards, settings views, skills marketplace, studio, and onboarding without exceeding `bundle-budget.json` or regressing live-media 60fps performance.

### Low
7. **Bundle Headroom Monitoring** — Keep `/app` comfortably under `260 KB` gzip and all routes within `bundle-budget.json` by dynamically loading secondary dialogs and using lean inline SVGs in shared chrome.

---

## 3. Phase Execution Tracker

- **Phase 1 — Full Codebase Audit & Persistent Tracker:** ✅ Complete (`docs/PROXIMA_UPGRADE_PROGRESS.md`)
- **Phase 2 — Critical Bugs, Security & Route Boundaries:** ✅ Complete (verified API ownership/CSRF/indexes/SW; added missing error/loading boundaries & `/studio` route in PR #53)
- **Phase 3 — Premium Glass UI Skill + Design Tokens & Primitives:** ✅ Complete (`.agents/skills/premium-glass-ui/SKILL.md`, theme-aware `--glass-*` tokens & `.glass-*` utilities in `src/app/globals.css`, `src/components/ui/glass.tsx`, `dialog.tsx`, `button.tsx`, `toast.tsx`)
- **Phase 4 — Navigation, Left-Side Mobile Drawer, Searchable Date-Grouped History:** ✅ Complete (`src/lib/chat/client/group-sessions.ts` + tests, `src/components/chat/sidebar.tsx` left-side swipe-dismiss drawer + body scroll lock + search + date groups, `src/components/chat/chat-header.tsx`, `src/components/chat/command-palette.tsx`)
- **Phase 5 — Cohesive Glass Polish Across Chat, Composer, Menus, Settings, Studio, Skills:** ✅ Complete (`composer.tsx`, `mode-menu.tsx`, `voice-menu.tsx`, `composer-vibes.tsx`, `empty-state.tsx`, `theme-menu.tsx`, `settings-view.tsx`, `memory-view.tsx`, `skill-preferences.tsx`, `skills-marketplace.tsx`, `studio-page-view.tsx`, `app/error.tsx`)
- **Phase 6 — Theme-Aware Glass & Preserved Spatial Ambient Audio:** ✅ Verified & Preserved (light/dark/accent-tinted glass tokens, GPU-safe `html[data-scene="media"]` overrides, preserved 460 Hz low-pass spatial muffling in Settings, drawers, voice/vibe/theme menus)
- **Phase 7 — Skills Marketplace & Studio Polish:** ✅ Complete (`skills-marketplace.tsx`, `skill-preferences.tsx`, `studio-page-view.tsx` upgraded to unified `.glass-panel` / `.glass-card` / `.glass-pill` / `.glass-input`)
- **Phase 8 — Database & Backend Reliability Audit:** ✅ Verified (schema indexes, cascades, ownership checks, rate limits, abort cleanup)
- **Phase 9 — Universal Autonomous AI Agent Architecture:** ✅ Complete (`src/lib/ai/agent/{types,tools,planner,index}.ts` + `agent.test.ts` covering Plan → Act → Observe → Evaluate → Continue → Verify, Zod-validated sandboxed tool registry, destructive approval gating, JSON fallback parser, bounded retries)
- **Phase 10 — Long-Running Persistent Task Recovery Integration:** ✅ Complete (`src/lib/ai/agent/runner.ts` + `runner.test.ts`, `/api/chat` durable `AgentCheckpoint` persistence in `Message.generationProgress`, `agent-continue` & `agent-approval` SSE events, automatic client checkpoint continuation in `stream-chat.ts` & `use-chat.ts`, `409 stale_checkpoint` guard, PGlite end-to-end API tests in `src/test/api/agent-chat-api.test.ts`)
- **Phase 11 — Full Verification, Live Preview & QA:** ✅ Complete (`npm run check` passing 100% — 65/65 files, 567/567 tests, 28/28 routes, all 10 bundle budgets; live preview verified)
- **Phase 12 — Interactive Agent UX, Expanded Sandboxed Toolset & Live Approval Controls:** ✅ Complete (`convert_units`, `analyze_text`, `extract_structured`, `format_table` in `src/lib/ai/agent/tools.ts`; one-tap composer **Agent** toggle pill + `.glass-dropdown` AttachMenu in `composer.tsx`; interactive glass **Approval required → Approve & continue** card in `message-item.tsx` wired to `approveStep` in `use-chat.ts` & `approvalRequired` reducer in `chat-state.ts`; `.glass-pill` Jump/Loading badges in `message-list.tsx`)
- **Phase 13 — Final Branding, Proxima Launch Splash & Compact Chrome Polish:** ✅ Complete (`src/components/brand/proxima-splash.tsx` + `proxima-splash.test.tsx` mounted globally in `src/app/layout.tsx` replaying the compact dual-orbit Proxima planet + typing `"Proxima"` splash on every load, refresh, and tab leave/return; replaced `"Hello, {name}"` + sparkle icon in `empty-state.tsx` with the compact Proxima planet emblem; removed `"Engine online"`, `"Tap send when you're ready"`, and shortcut descriptions across `sidebar.tsx`, `composer.tsx`, `empty-state.tsx`, and `chat-header.tsx`; made the composer box sleeker & smaller; added Agent Mode command palette action and lazy-loaded `VoiceMenu` to improve `/app` first-load JS)

---

## 4. Verification Log

| Batch | Scope | Checks Run | Result |
|---|---|---|---|
| PR #51–#53 | Decoupled audio, mobile WebP, device-matched themes, collapsible rail, `⌘K`, tabbed Settings, `/studio`, route boundaries | `npm run check` | ✅ 61 files / 553 tests, 28 routes, all budgets pass |
| Batch 1 & 2 (`826d698`) | `premium-glass-ui` skill, unified theme-aware glass tokens/utilities/primitives, cohesive glass polish across all views/menus/dialogs/toasts/errors, left-side mobile drawer + swipe + scroll lock + searchable date-grouped history, `src/lib/ai/agent/` autonomous agent foundation | `npm run check` (`eslint`, `next typegen && tsc --noEmit`, `vitest run`, `next build`, `check:bundle`) | ✅ 0 lint/TS errors, **63/63 files (559/559 tests)**, 28/28 routes, all 10 budgets pass (`/app` 257.1/260 KB) |
| Batch 3 — Phase 10 (`23dabfb`) | Server-side agent runner (`src/lib/ai/agent/runner.ts`), durable `/api/chat` `AgentCheckpoint` persistence + timeout recovery + `409 stale_checkpoint` protection, SSE `agent-continue` / `agent-approval`, client auto-continuation in `stream-chat.ts` & `use-chat.ts`, real PGlite integration tests | `npm run check` + live HTTP smoke checks | ✅ 0 lint/TS errors, **65/65 files (567/567 tests)**, 28/28 routes, all 10 budgets pass (`/app` 257.4/260 KB) |
| Batch 4 — Phase 12 (`d1abb3b`) | Expanded sandboxed tools (`convert_units`, `analyze_text`, `extract_structured`, `format_table`), interactive glass approval banner (`Approve & continue`), one-tap composer Agent toggle pill, glass AttachMenu & list pills, unit & PGlite integration tests | `npm run check` + live HTTP smoke checks | ✅ 0 lint/TS errors, **65/65 files (570/570 tests)**, 28/28 routes, all 10 budgets pass (`/app` 257.5/260 KB) |
| Batch 5 — Phase 13 (Final) | Compact Proxima launch splash on every load/refresh/tab-return (`ProximaSplash` + tests), Proxima planet emblem in `EmptyState` (removed greeting & sparkle), removed engine status & shortcut hints, compact composer sizing, Command Palette Agent toggle, lazy-loaded `VoiceMenu` | `npm run check` + live HTTP smoke checks | ✅ 0 lint/TS errors, **66/66 files (572/572 tests)**, 28/28 routes, all 10 budgets pass (`/app` 255.8/260 KB) |
| 2026-12-09 — Re-audit / SSRF redirect hardening | Re-inspected routes, auth, Prisma schema, AI/image/speech providers, chat state, settings, skills, studio, theme audio, sandbox, and deployment config. Changed `src/lib/sandbox/web-scrape.ts` to disable automatic redirects, validate every destination before following it, cap redirects at five, and share one deadline across the chain. Added six regression tests in `src/lib/sandbox/web-scrape.test.ts`. | Focused Vitest, full `npm run check`, baseline A/B production build, production HTTP smoke checks | ✅ Lint, TypeScript, production build, **69/69 files / 596/596 tests** pass; public pages return 200 and private APIs return 401 without a session. ⚠️ Bundle guard still fails on pre-existing `/app` 261.7/260 KB and `/studio` 170.2/170 KB overages; an untouched-source build produced identical numbers. |
| 2026-12-09 — Dependency security patches | Updated DOMPurify to 3.5.1, cross-spawn to 7.1.2, minimatch to 11.0.12, and added a scoped Effect 3.22.6 override for Prisma's pinned 3.20.0 dependency. No framework or Prisma major-version change. | `npm audit`, Prisma generate/validate, full `npm run check` | ✅ Audit reduced from 1 critical / 4 high / 1 low to **0 vulnerabilities**; Prisma 7.10.1 generation and schema validation pass; lint, TypeScript, production build, and **596/596 tests** pass. Bundle results unchanged at the two known pre-existing overages. |
| 2026-12-09 — Setup-doctor access control | Gated `GET /api/status?setup=1` behind a signed-in session or a dedicated `SETUP_CHECK_TOKEN` bearer/header token. Added constant-time token comparison, rejected query-string tokens, limited setup checks to three per visitor per five minutes, and kept the regular public status ping unchanged. Added route/access/env tests and updated recovery documentation. | Focused Vitest, full `npm run check` | ✅ Lint, TypeScript, production build, and **71/71 files / 608/608 tests** pass. Unauthenticated setup requests return 401 before diagnostics run. Bundle guard still reports only the known `/app` 261.7/260 KB and `/studio` 170.2/170 KB overages. |
| 2026-12-09 — Scraper response bounds | Replaced whole-body `response.text()` reads with a streaming reader capped at 512,000 decompressed bytes. The reader cancels the upstream body at the cap and decodes UTF-8 incrementally across chunk boundaries. Added regression tests for oversized streams, cancellation, split UTF-8, empty bodies, and mixed public/private DNS answers. Documented the remaining native-fetch DNS rebinding gap. | Focused Vitest, full `npm run check` | ✅ Lint, TypeScript, production build, and **71/71 files / 612/612 tests** pass. Bundle guard still reports only the known `/app` 261.7/260 KB and `/studio` 170.2/170 KB overages. |
| 2026-12-09 — Memory API reliability & abuse controls | Added the shared per-user API rate limit to memory consent, clear-all, edit, and delete mutations. Replaced raw `request.json()` in `/api/memory/[id]` with bounded `readJson()`. Added route tests for malformed JSON, oversized bodies, rate-limit rejection, ownership scoping, and successful mutations. | Focused Vitest, full `npm run check` | ✅ Lint, TypeScript, production build, and **73/73 files / 625/625 tests** pass. Malformed memory edits now return 400 instead of 500; oversized bodies return 413. Bundle guard still reports only the known `/app` 261.7/260 KB and `/studio` 170.2/170 KB overages. |

---

## 5. 2026-12-09 Source Re-Audit & Next Checklist

The earlier phases are preserved. This re-audit is based on the current branch, not on assumptions from the previous completion notes. No database migration or framework replacement was made; dependency changes are limited to compatible patched releases.

### Verified strengths
- Existing Auth.js JWT sessions, protected-route proxy, server-side `requireUser()` / `requireApiUserId()`, same-origin mutation checks, Zod validation, owner-scoped database reads, cascades, CSP/security headers, and rate-limited AI/image/speech routes remain intact.
- Chat streaming, durable coding/agent checkpoints, temporary chats, memory consent controls, skills selection, image ownership/signing, voice fallback, responsive layouts, and the persistent root-level theme backdrop are implemented in source.
- Theme audio already lives in the root layout, uses a separate persistent `<audio>` element, reference-counted overlay muffling, and a 460 Hz low-pass Settings effect. The main `/settings` route acquires the muffle token without stopping playback.

### Prioritized remaining work
1. **Dependency security (high) — completed:** DOMPurify 3.5.1, cross-spawn 7.1.2, minimatch 11.0.12, and a scoped Effect 3.22.6 override resolve all current audit findings. `npm audit` reports zero vulnerabilities; Prisma remains 7.10.1 and its generate/validate commands pass.
2. **Public setup doctor (high) — completed:** `GET /api/status?setup=1` now requires a signed-in session or a dedicated `SETUP_CHECK_TOKEN` header, rejects query-string tokens, and uses a three-per-five-minutes rate limit. The regular `/api/status` ping remains public. Recovery instructions are documented in `docs/ACCOUNTS.md`, `docs/API.md`, and `docs/DEPLOY.md`.
3. **Scraper response bounds (high) — completed:** redirect destinations are validated manually, and response bodies are now read through a streaming 512,000-byte cap that cancels the upstream body and preserves split UTF-8 characters.
4. **Scraper DNS rebinding (high, remaining):** DNS answers are validated before fetching, but native `fetch` resolves the hostname again and does not expose per-request lookup pinning. A rebinding-capable resolver can therefore change the answer between validation and connection. Close this only with a reviewed transport-level solution (custom agent/dispatcher or pinned `http`/`https` requests) plus redirect, TLS/Host, timeout, and streaming tests; do not add an unreviewed transitive dependency.
5. **Memory API reliability/abuse controls (medium) — completed:** all memory mutations now use the shared per-user API rate limit, and `/api/memory/[id]` uses bounded `readJson()`. Malformed JSON returns 400, oversized bodies return 413, and rate-limited writes never reach the store.
6. **Theme-audio navigation edge case (medium):** `/settings` muffles correctly, but `/settings/memory` does not acquire a muffle token. Navigating between them can release the Settings effect even though the root audio element keeps playing. Add the same reference-counted hook and a navigation-lifecycle regression test.
7. **Bundle budgets (medium):** `/app` and `/studio` exceed their existing guards. Reduce first-load JS rather than raising budgets; the overages are confirmed pre-existing.
8. **Skills concurrency (medium):** the three-skill selection limit uses a count followed by a separate update, so simultaneous requests can exceed the cap. Enforce it transactionally if the database/concurrency model supports it.
9. **Visual/device QA (pending):** source review is complete for the main product surfaces, but no claim of real-device visual, screen-reader, Lighthouse, or audio-device verification is made. Check 360/390/768/1280 px, keyboard navigation, reduced motion, and theme-audio behavior on physical devices.

### Environment note
- `SETUP_CHECK_TOKEN` is a new optional server-only variable. When unset, the setup doctor remains available to signed-in users; configuring it preserves terminal-based recovery when login is misconfigured. No database migration is required.
- `npm ci` could not download Prisma's schema engine because this sandbox blocks `binaries.prisma.sh`. Prisma 7 client generation and validation were completed locally with `PRISMA_SCHEMA_ENGINE_BINARY=/bin/true`; generation uses the packaged WASM tooling and does not connect to a database. This was a command-local workaround only: no Prisma binary path was added to project config, and no migration/deployment against a real database is claimed.
- Prisma's `@prisma/config` pins Effect 3.20.0 exactly. The scoped `effect: 3.22.6` override stays within the same major version and removes the reported ReDoS finding; Prisma generation and schema validation were rerun successfully after the override.
