# Proxima — Internal Architecture Audit & Upgrade Log

Baseline audit for the internal intelligence/performance upgrade. UI/UX is
frozen by policy: nothing in this programme may change pages, chat
interface, layout, colours, typography or animations. Everything below is
server/runtime-internal.

## Dependency map (server request path)

```
POST /api/chat (src/app/api/chat/route.ts, ~1,360 lines)
 ├─ auth           lib/auth/api → getApiUserId
 ├─ validation     lib/validation (chatRequestSchema), lib/api/http (withApi, readJson)
 ├─ origin/rate    lib/api/security, lib/rate-limit (DB-backed fixed window)
 ├─ skills         lib/skills/runtime → resolveSelectedSkills
 ├─ images         lib/image/store → loadChatImages (owner-scoped)
 ├─ persistence    lib/db (Prisma) — conversation + message + generationProgress
 ├─ context        DB last-N turns / guest history → runtime/context-builder (budget)
 ├─ memory         lib/memory/store → relevantMemories / rememberMessage
 ├─ system prompt  lib/ai/prompt + lib/identity + memory + skills + lib/ai/mode-prompts
 ├─ provider       lib/ai/index → getAiProvider(mode)
 │    └─ providers/chain (primary→fallback, TTFT deadline, circuit breaker)
 │         ├─ providers/nvidia.ts (790 lines)
 │         ├─ providers/gemini.ts / openrouter.ts / mock.ts
 │         └─ reply.ts (stream passthrough or complete→typeOut)
 ├─ agent/coding   lib/ai/agent/*, lib/ai/coding-task (checkpointed, resumable)
 ├─ sandbox bridge lib/sandbox/chat-command-bridge, lib/cloud/sandbox/*, lib/execution/*
 └─ SSE out        lib/api/sse (createSseStream; cancel→onCancel, heartbeat ping)
        client: lib/chat/client/stream-chat + sse.ts → use-chat → chat-app
```

Supporting subsystems: `lib/connectors/github.ts` (repository selection +
agent contract), `lib/image/*` (Cloudflare-only generation, DB byte
storage), `lib/speech/*` (edge/pollinations/openai TTS behind
`/api/speech`), `lib/workspaces/*` + `lib/execution/*` (agent workspaces),
`lib/admin/*` (dashboard + key-gated read-only page), Capacitor Android
shell in `android/`.

## Oversized files (audit snapshot)

| File | Lines | Note |
| --- | --- | --- |
| `src/app/api/chat/route.ts` | 1,358 | Single POST handler; extraction candidate (see Roadmap) |
| `src/components/sandbox/sandbox-workspace.tsx` | 1,096 | UI — frozen by policy |
| `src/components/chat/chat-app.tsx` | 1,040 | UI — frozen |
| `src/lib/ai/providers/nvidia.ts` | 790 | Provider internals; working, tested |
| `src/lib/ai/coding-task.ts` | 499 | Checkpointed coding runs |
| `src/lib/ai/agent/tools.ts` | 481 | Tool registry |

## Findings implemented in this upgrade

1. **Context overflow risk (Phase 4).** History was bounded by turn count
   only (≤20). Twenty long coding replies can exceed provider context
   windows and fail opaquely. Added `src/lib/chat/runtime/context-builder.ts`:
   token estimation (~4 chars/token) + per-mode budgets (28k for
   thinking/analyze/coding; 10k fast), trimming oldest-first, always keeping the newest
   turn whole. Typical histories are untouched. Unit-tested.
2. **No provider circuit breaker (Phase 6).** A down primary cost every
   request the full 45s first-token deadline before fallback. `chain.ts`
   now opens a circuit after 3 consecutive pre-answer failures for 60s
   (half-open probe, instant reopen on failure, user aborts never counted,
   success resets). Clock injectable; 4 new tests.
3. **Blurred logs (Phase 15 seed).** New `src/lib/observability/log.ts`:
   single-line JSON {ts, level, event, …fields} with secret-key redaction.
   Chat route emits `chat.request` (requestId, mode, durationMs, aborted)
   per streamed request and `chat.history_trimmed` on context trims;
   provider fallback events migrated from `console.warn` strings.
4. **Route decomposition — increment 2 (Phase 2).** Extracted three more
   self-contained sections from the chat handler into tested runtime
   modules: `runtime/intent-router.ts` (mode/intent derivation +
   continuation-shape guards), `selectContextImageIds` in
   `context-builder.ts` (most-recent image turn selection), and
   `runtime/error-detail.ts` (bounded, credential-scrubbed provider
   error detail + which codes may expose it). Behaviour-identical;
   the handler keeps only orchestration + DB/SSE plumbing.
5. **Route decomposition — increment 3 (persistence).** The save/resume
   block moved to `runtime/persistence.ts` (`persistUserMessage` +
   `resolveCheckpointRepository`): conversation writes, retry reuse,
   interrupted-reply resume branching, stale-continuation 409s, and
   checkpoint repository re-validation. DB/GitHub are mocked in its
   13 tests; route handler keeps orchestration only.
6. **Memory near-duplicates (Phase 5).** `relevantMemories` could return
   the same fact twice (rows learned under different keys), wasting prompt
   slots. Retrieval now dedupes by normalized text before slicing, and
   backfills with the next distinct memory. Consent checks, expiry filter
   and user scoping unchanged. DB-mocked tests added.

7. **Route decomposition — increment 4 (stream runner).** The ~810-line
   SSE callback moved verbatim into `runtime/stream-runner.ts`
   (`runChatStream`): meta/status events, waking indicator + heartbeat,
   the direct-command / file-by-file coding / agent-loop / plain
   streaming branches, checkpoint persistence, done/error events. The
   handler prepares a context object and passes it in; abort plumbing
   (client disconnect → `clientGone`, timeout) stays in the handler.
   Shell execution helpers moved with it (still fetch-based against
   the isolated internal route — no sandbox SDK in the graph). The
   handler is now ~314 lines of orchestration. Covered by tests for
   the plain path, provider-error redaction, and client-gone saves.

8. **Rate-limit pruning correctness (Phase 11) + circuit health (Phase 15).**
   Counter cleanup previously used the *current* rule's window, so a
   one-minute rule tidying up could delete a still-active hourly
   sandbox-proof counter. Pruning now retains ten of the longest window
   across all rules (`pruneRateLimitRows`). The fallback chain exposes a
   `health()` snapshot (circuit state, failure count, cooldown remaining)
   via the new optional `AiProvider.health`, passed through the Gemini
   vision wrapper, and `/api/status` reports the coding chain's coarse
   `circuit` state alongside the existing ping fields.

9. **Preserved-context note for trimmed turns (Phase 4).** Budget trimming
   stays oldest-first, but dropped *user* turns now leave a compact
   deterministic excerpt note in the system section (first two + last two
   dropped user turns, ≤140 chars each), so standing instructions stated
   once don't silently vanish from long conversations. No AI call, recent
   turns untouched, empty when nothing was trimmed. (Vision routing was
   also audited for Phase 3: the NVIDIA provider already routes pictures
   to its vision model in every mode and pre-reads via a vision model
   when the answering model can't see — no gap found.)
10. **Write-time memory consolidation (Phase 5).** New memories now
    supersede older near-duplicate rows at write time (token-Jaccard
    ≥ 0.75 over content tokens) inside one transaction — delete and
    insert commit together, so a fact is never lost mid-consolidation
    and the store stops accumulating re-worded copies of the same fact.
    Exact duplicates still merge via the `(userId, key)` unique index;
    distinct facts (subset similarity ≈ 0.67) are untouched. Consent,
    expiry, and category behavior unchanged; no schema change.

11. **Intent-aware code routing (Phase 3).** Recognised code-build intent
    (`codeBuildIntent` in `intent-router.ts`, message-local and
    agent-gated) now routes without touching the picked persona:
    Fast-mode builds join the long-output OpenRouter-first chain (shared
    cached instance and circuit breaker with Coding mode), and every
    mode carries a code-artifact output floor (`CODE_BUILD_MAX_TOKENS`
    via `AiRequest.maxTokens`, clamped to the provider ceiling), so a
    script asked in Fast mode no longer truncates at Fast's 768-token
    conversational cap. The reasoning modes keep the primary model —
    their pick is the reasoning itself, which the OpenRouter route
    cannot offer (`enableThinking: false` there by design).
12. **Admin credential env handling (bugfix).** Both admin gates read
    their secrets raw, so the common pasted-secret mistakes broke them
    and one variable was read by nothing: `ADMIN_KEY` was only trimmed
    (pasted quotes or a leading `ADMIN_KEY=` survived and never matched),
    and `ADMIN_PASSWORD` was consulted by no login code at all —
    `/admin/login` only ever accepted a locally provisioned DB hash, so
    a password managed in the host environment settings could never
    sign in ("Invalid administrator credentials" for the exact saved
    password). Both keys now go through `cleanEnvValue` (and join
    `CLEANED_ENV_KEYS`), the typed key is trimmed, and
    `authenticateAdmin` accepts the env password (timing-safe compare,
    ≥12 chars), re-syncing the stored hash to it on success with the
    provisioned-hash path unchanged as fallback. Identity always comes
    from a real ADMIN row (created on first env sign-in).
13. **Provider health counters (Phases 6/15).** The fallback chain now
    keeps cumulative counters (requests, primary successes/failures,
    fallbacks, circuit openings) exposed via `ProviderHealth.counters`
    and `/api/status` — admin-session-only (lazy, cookie-gated guard
    import; anonymous pings never load auth/DB paths and still get just
    the coarse public `circuit` state). User aborts never count, same
    as failure tracking. TTFT percentiles remain deferred: request logs
    are stdout-only, so percentiles need an aggregation pipeline rather
    than an in-process tally.
14. **Env-secret hygiene sweep (bugfix class).** After the admin
    sign-in bug (item 12), every secret-shaped `process.env` read in
    `src` was audited against `CLEANED_ENV_KEYS`. Three gaps closed:
    `IMAGE_SIGNING_SECRET` (read raw + trim in `image/public-url.ts` —
    a quoted paste would sign with different bytes than the same secret
    pasted clean), `SETUP_CHECK_TOKEN` (already cleaned at its read
    site; now in the list for uniformity), and `ALLOWED_ORIGINS` (a
    quoted whole value poisoned the first/last allowlist entries).
    Remaining uncleaned reads are platform-set (`NODE_ENV`,
    `VERCEL_ENV`, `NEXT_RUNTIME`) or numeric timeouts that fall back
    safely on NaN. (`AUTH_RESEND_KEY` exists in the host settings but
    is read by no code — dead config, harmless.)
15. **In-process TTFT percentiles (Phases 6/15).** The fallback chain
    now samples time-to-first-delta per primary attempt (last 200,
    reasoning counts as alive — same semantics as the first-token
    deadline) and `health()` reports nearest-rank p50/p95 inside the
    admin-gated counters (item 13), so no log-aggregation pipeline is
    needed. Caveat: samples are per-process, so on serverless they
    describe the answering instance, not a fleet-wide histogram.
16. **Vendor identity leaks removed from live chat (bugfix).** On tricky
    questions the model could name its underlying vendor ("using the
    NVIDIA model") in streamed replies. Two gaps: the leak replacements
    only covered Google/Gemini phrasings, and the streamed chat path
    never ran the cleaner (only whole-reply paths did). Five
    NVIDIA/Nemotron patterns added (tightly scoped so legitimate
    technical writing about NVIDIA hardware is untouched), the identity
    prompt now explicitly forbids naming the underlying model, and a
    sentence-buffered streaming scrubber (`createIdentityLeakScrubber`)
    cleans live text in the plain chat loop before display/persistence
    — fenced code passes through untouched. Agent-mode final answers
    and shell-command output remain unscrubbed by design (strict JSON
    tool turns and raw command output must never be rewritten).

## Already sound (verified during audit — no change needed)

- **Streaming (Phase 7):** client disconnect propagates
  (`request.signal` → `clientGone` abort), heartbeat interval cleared in
  `finally`, SSE `cancel` wired to abort, interrupted replies persist
  resumable progress instead of false completion.
- **Provider fallback semantics:** pre-token-only fallback (never mixes
  two models mid-answer), first-token deadline cleared on first delta so
  long healthy streams aren't cut.
- **Memory write path:** deterministic extraction, `(userId, key)` unique
  index + `skipDuplicates`, expired rows pruned on write, near-duplicate
  supersede at write time (item 10), server-side consent gate.
- **Agent checkpoints:** coding/agent continuations re-validate scope and
  approval ownership server-side on every resume; stale approvals 409.
- **Images:** single Cloudflare provider, owner-scoped DB storage,
  size/MIME limits in `lib/image/limits.ts`.
- **Voice:** `/api/speech` rate-limited per identity, provider chain with
  device fallback on the client, blob cache bounded in `use-voice-output`.

## Roadmap (deferred, in priority order)

1. **Stream-runner branch split (Phase 2, optional):** decomposition is
   complete — the handler is orchestration-only (~314 lines). Splitting
   the runner's four execution branches further is only worthwhile once
   the SSE contract tests in `src/test/api/` run in CI (they currently
   can't load without a database).
2. ~~**Intent-aware model routing (Phase 3):**~~ code-build intent
   routing shipped as item 11; vision already handled in-provider.
   Current-info routing (a search tool in plain chat) remains deferred:
   the plain stream path has no tool loop, and adding one safely is a
   larger contract change than the routing win.
3. **AI-summarised long-term context (Phase 4, continued):** rolling
   summary of trimmed turns stored per conversation. The deterministic
   excerpt note covers the common "stated once" case today without an
   extra model call on the request path. Storage audit: `Conversation`
   has no JSON/metadata field, so a rolling summary needs a schema
   migration that cannot be verified against a real database from the
   sandbox — deferred until migrations can be proven end-to-end.
4. ~~**Memory consolidation (Phase 5, continued):**~~ shipped as #10
   above (write-time supersede); retrieval dedupe remains as the read-side
   guard.
5. ~~**Provider health metrics (Phases 6/15):**~~ failure counters
   shipped admin-gated as item 13; in-process TTFT percentiles shipped
   as item 15 (no log pipeline needed).
6. **Repository intelligence (Phase 9):** audited — there is no
   persistent index to incrementally maintain. Retrieval is live
   (`repository_command` runs grep/find/rg in the sandbox workspace;
   `repository_status` lists up to 120 files). A maintained symbol
   index would need invalidation across every workspace mutation path
   (write/delete/command) plus storage, so it stays deferred until
   repository sizes or agent-run evidence demand it — not built
   speculatively.
7. **Android (Phase 18):** lifecycle/network audit requires a device
   build to verify — not attempted blind.

## Compatibility

No endpoint, payload, schema or UI changes. SSE event shapes unchanged.
No migrations. No new environment variables. `createFallbackProvider`
options are additive with safe defaults; existing call sites unchanged.
