<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# AI provider: NVIDIA

PROXIMA answers with **NVIDIA NIM**. Everything happens on the server: the
browser never sees a key, a URL or a model name.

```
browser ──POST /api/chat──▶ Next.js route ──▶ NVIDIA
```

## 1. Add your key (2 minutes)

1. Copy the template:

   ```bash
   cp .env.example .env.local          # Windows: Copy-Item .env.example .env.local
   ```

2. Get a key at <https://build.nvidia.com> (top right → **Get API Key**).
3. Open `.env.local` and paste it after `NVIDIA_API_KEY=`.
   Leave the quotes off. Never commit `.env.local` — it is already in `.gitignore`.
4. Restart the dev server (`npm run dev`).

`.env.example` is committed on purpose and contains **no** keys.

## 2. Test it before touching the app

```bash
npm run ai:check
```

This sends one tiny streamed request through the same code path and prints:

```
Model:  nvidia/nemotron-3.5-super-vl-120b-a12b
Base:   https://integrate.api.nvidia.com/v1
Sending one streamed test message…

First token: 780 ms
Reasoning:   412 characters (hidden in the app)

Answer:
A GPU is a processor built to run thousands of simple calculations in parallel.

Total: 2210 ms · PASS
```

**Curl equivalent** (needs `NVIDIA_API_KEY` exported in your shell):

```bash
export NVIDIA_API_KEY="nvapi-…"   # never paste a key into a file you commit

curl -sS https://integrate.api.nvidia.com/v1/chat/completions \
  -H "Authorization: Bearer $NVIDIA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "messages": [{"role":"user","content":"Write a limerick about GPU computing."}],
    "temperature": 1,
    "top_p": 0.95,
    "max_tokens": 256,
    "reasoning_effort": "low",
    "chat_template_kwargs": {"enable_thinking": true},
    "stream": false
  }'
```

A `401` means the key is wrong; a `404` means the model name is wrong.

## 3. Settings

| Variable                 | Default                                    | What it does                                                |
| ------------------------ | ------------------------------------------ | ----------------------------------------------------------- |
| `AI_PROVIDER`            | `nvidia`                                   | `nvidia` or `mock`                                          |
| `NVIDIA_API_KEY`         | —                                          | The ONE key for text, Fast mode, thinking and pictures. Server only. |
| `OPENROUTER_API_KEY`     | —                                          | Optional: enables OpenRouter for Coding mode. Server only.  |
| `NVIDIA_MODEL`           | `nvidia/nemotron-3.5-super-vl-120b-a12b`   | Main model: reads text, images, document pages and video    |
| `NVIDIA_FAST_MODEL`      | `nvidia/nemotron-3.5-lightning-30b-a3b`    | Compact text model used by Fast mode (`off` disables)       |
| `NVIDIA_VISION_MODEL`    | `off`                                      | Optional fallback reader only when `NVIDIA_MODEL` is text-only |
| `NVIDIA_MAX_TOKENS`      | `16384`                                    | Ceiling for one answer, including reasoning                 |
| `NVIDIA_ENABLE_THINKING` | `true`                                     | Let the model reason privately (`chat_template_kwargs`)     |
| `NVIDIA_REASONING_BUDGET`| `2048`                                    | Medium hidden-reasoning budget for budget-based models (Low = ¼, High = 4×) |
| `NVIDIA_TIMEOUT_MS`      | `45000`                                    | How long to wait for NVIDIA to produce the first token (ms) |
| `AI_TIMEOUT_MS`          | `110000`                                   | Total budget for non-coding replies                          |
| `AI_CODING_TIMEOUT_MS`   | `290000`                                   | Per-request Coding deadline in ms (capped at 295000)         |
| `AI_CODING_IDLE_TIMEOUT_MS` | `180000`                                | No-output coding timeout in ms (capped at 275000)            |
| `OPENROUTER_TIMEOUT_MS`  | `150000`                                   | OpenRouter first-token deadline in ms (capped at 275000)     |

Request shape (`src/lib/ai/providers/nvidia.ts`): `stream: true`; `temperature`,
`top_p` and `max_tokens` come from the selected answer mode (Thinking, Fast,
Coding, Analyze — see `src/lib/ai/modes.ts`), capped by `NVIDIA_MAX_TOKENS`.
Without OpenRouter, NVIDIA Coding is capped at 16,384 tokens per call. If the
model reports `finish_reason: "length"`, the provider can request continuations
(up to eight, subject to the overall deadline).

### OpenRouter for Coding

Add `OPENROUTER_API_KEY` to `.env.local` or the deployment's server-side
environment variables and restart or redeploy. No other provider setting is
required. Coding mode, including multi-file planning and file generation, uses
`nvidia/nemotron-3.5-lightning:free` through OpenRouter with
`max_tokens: 65536` and reasoning disabled. The existing OpenAI-compatible SDK
streams the response; no OpenRouter SDK installation is needed. NVIDIA's
`NVIDIA_MAX_TOKENS` does not cap OpenRouter. Other modes continue to use the
configured normal provider. Explicit `AI_PROVIDER=mock` keeps all modes offline.

If the OpenRouter key is absent, or OpenRouter fails before sending answer text,
the normal provider is used instead. Once answer text has streamed, the app
will not mix in another provider's answer; interrupted work can be resumed.
OpenRouter's free endpoint can rate-limit requests or be unavailable, and
NVIDIA may have a smaller per-call token limit. The access-controlled `GET /api/status?setup=1` reports
whether the key is configured, not whether it or the quota works. OpenRouter
receives the prompt and conversation context; attached pictures are read with
the same `NVIDIA_API_KEY` (via Super VL), so coding requests can see screenshots.

65,536 is the requested **per-call ceiling**, not a guaranteed response length.
The default Coding deadline is 290 seconds per request and this route requests a
300-second hosting limit; your hosting plan can impose a shorter limit. Signed-in
saved projects checkpoint each file, and the browser automatically starts a new
request with a fresh deadline for the next file. It also retries a timed-out file
up to twice from the last saved checkpoint. A single file can still exceed the
request limit; its unverified draft is not resumed across requests. OpenRouter
can change model availability and limits, and multiple requests consume quota.

Coding mode first produces a planned folder tree, then outputs each file with
its relative path and a separate code block. The tree is a plan, not a claim
that every file has already been written. Signed-in non-temporary chats save
completed files and can resume after an interruption. Temporary and guest chats
are not saved, so retrying starts again. A malformed file gets up to two
format-repair attempts; unfinished attempts are not marked complete. Up to
400,000 characters of completed output are included as context for later files;
older content is marked as omitted. Plans are limited to 12 files. Generated
code should still be reviewed and run before use. While a file
is being generated, a live draft may be shown separately; it is unverified and
is not saved until the whole file passes the completion check. A silent coding
stream is stopped after 180 seconds without model output or internal continuation
activity by default; OpenRouter's SSE keep-alive comments alone do not reset this
limit. A saved chat can then retry from its last completed file. The overall request and hosting
deadlines still apply, even if the model is actively generating.

### One key, native multimodal reading

One `NVIDIA_API_KEY` powers every role — no second key, no separate vision
account, and no two-step picture description:

| Role | Default model | Setting |
| --- | --- | --- |
| Thinking / Analyze, text, code and all picture reading | `nvidia/nemotron-3.5-super-vl-120b-a12b` | `NVIDIA_MODEL` |
| Fast mode (text-only questions) | `nvidia/nemotron-3.5-lightning-30b-a3b` | `NVIDIA_FAST_MODEL` |

Nemotron 3.5 Super VL accepts images inline (`image_url` data URLs), so
attached PNG/JPEG/WebP screenshots, charts, tables, OCR and document page
images go straight into the same chat request. Text and code files are sent
inline with the message. NVIDIA's chat endpoint accepts images rather than raw
PDF bytes, so attach a page image or screenshot for a PDF. When the active
model is text-only and `NVIDIA_VISION_MODEL` is set explicitly, Proxima still
falls back to a separate reader using the same `NVIDIA_API_KEY`.

Fast mode sends `reasoning_effort: "none"` and `enable_thinking: false`, uses
the compact Lightning model for text-only questions, streams from the first
byte without the first-sentence filler buffer, and keeps a short context window.
Pictures in Fast mode stay on Super VL with reasoning off. If the fast model is
not served by an endpoint, the request automatically retries on `NVIDIA_MODEL`.

### Thinking effort: Low / Medium / High

The effort picker in the mode menu maps to the active model's native control
(`src/lib/ai/providers/nvidia.ts`):

- **Super VL** (`reasoning_effort`): `low`, `medium`, `high` — no token budget
  field is sent, because NVIDIA warns that budget caps can leave its answer
  empty.
- **Lightning / Omni** (`reasoning_budget`): 512 / 2,048 / 8,192 hidden
  reasoning tokens, capped at 60% of the mode's `max_tokens` so reasoning can
  never consume the whole output budget. When no effort is stored, the
  configured `NVIDIA_REASONING_BUDGET` is used.

Reasoning and the visible answer share `max_tokens`, so Thinking and Analyze
have generous budgets (16,384 and 8,192) to make High effort actually deeper
without starving the answer. Fast and Coding always disable reasoning.

## 4. Reasoning is private

Nemotron streams two things:

| Stream field            | Where it goes                                                      |
| ----------------------- | ------------------------------------------------------------------ |
| `delta.reasoning_content` | Nowhere by default. Sent as an SSE `reasoning` event only when the browser asks (Settings → **Show reasoning**). Never stored in the database. |
| `delta.content`         | The answer: streamed to the screen, cleaned of filler, saved once complete. |

If the model fails after reasoning but before writing text, the error is surfaced
to the user — reasoning alone is not counted as an answer.

## 5. Check the live app

1. `npm run dev`
2. Open <http://localhost:3000/app> and send a message.
3. The dot in the sidebar footer shows the engine status (`/api/status`).
4. Run `curl -H "Authorization: Bearer $SETUP_CHECK_TOKEN" "http://localhost:3000/api/status?setup=1"`
   (or open it with a signed-in session) to send one real test message and see
   which engine answered — without showing any key.

If NVIDIA is unavailable, the chat will show an error and the server logs will include the provider failure details.
