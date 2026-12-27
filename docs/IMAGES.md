<!--
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
-->
# Pictures in PROXIMA

Three things live here:

1. **Upload** — attach a picture to a chat and ask about it.
2. **Create** — type a prompt and get a new picture.
3. **Edit** — upload or pick a picture and describe the change.

Create or edit pictures directly in chat: describe a new picture, attach one and
ask for a change, or choose **Create in chat** from the compact + menu. An edit
follow-up such as “make the sky stormy” uses the latest picture in the chat.
Choose **Open Image Studio page** from the chat command menu for the full studio
and gallery. Results are private to your account, can be downloaded, edited
again, or attached to a message with **Use in chat**.

## Where the files go

There is nothing extra to configure: picture bytes are stored in Postgres in the
`ImageAsset` table and served by `/api/images/:id` (owner only). That keeps the
feature working on the free plan, with no S3/Cloudinary account to set up. The
browser shrinks every upload to at most 1280 px / JPEG before sending it, and an
account keeps its newest 120 pictures.

## Choose an engine

Proxima first tries **Puter.js in the browser** for chat and Studio create/edit
requests. Puter may ask for its own sign-in or credits; Proxima does not add a
Puter API key to the app. When Puter is unavailable or the request fails,
Proxima tries the configured server-side engine below instead.

Puter can return either a data URI or a temporary hosted URL. Proxima reads the
bytes, shrinks the result, and saves it to the same private Postgres gallery as
server-generated pictures. It does not leave a temporary hosted URL in chat.
Saved image turns require a normal (not Temporary) chat. Cloudflare Workers AI is
the default server fallback and needs `CLOUDFLARE_ACCOUNT_ID` and
`CLOUDFLARE_API_TOKEN`; keep both on the server, never in browser variables.

Set `IMAGE_PROVIDER` on the server (or in `.env.local`) to choose the fallback:

| Value            | Engine                             | Create | Edit | Key needed                          |
| ---------------- | ---------------------------------- | :----: | :--: | ----------------------------------- |
| `cloudflare` (default) | Cloudflare Workers AI FLUX.2 klein 4B | ✅ | ✅ | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` |
| `auto`           | configured providers, with Cloudflare first when configured | ✅ | ✅ | — |
| `cosmos`         | NVIDIA Cosmos3 Nano (image, video, image-to-video edit), with fallbacks | ✅ | ✅ | `COSMOS_API_KEY` / `IMAGE_GENERATION` / `NVIDIA_API_KEY` |
| `pollinations`   | Pollinations image API             |   ✅   |  ✅  | `POLLINATIONS_API_KEY`              |
| `pollinations-classic` | Pollinations Classic keyless image (768×768, 1/45s, watermarked) | ✅ | — | — |
| `openrouter`     | OpenRouter SDK Images API          |   ✅   |  ✅  | `OPENROUTER_API_KEY`                |
| `nvidia`         | NVIDIA FLUX.1 dev + FLUX.1 Kontext |   ✅   |  ✅  | `IMAGE_GENERATION`, `IMAGE_EDITING` |
| `openai`         | OpenAI Images (`gpt-image-1`)      |   ✅   |  ✅  | `OPENAI_API_KEY`                    |
| `mock`           | Offline preview (SVG card)         |   ✅   |  ✅  | —                                   |

Cloudflare Workers AI uses `@cf/black-forest-labs/flux-2-klein-4b` for both
creation and editing. Override it with `CLOUDFLARE_IMAGE_MODEL` if needed. The
REST request uses `multipart/form-data` (including for prompt-only generation),
with `prompt`, `width`, and `height`; edits add `input_image_0`. Proxima resizes
edit references to fit within 480×480, below Cloudflare's 512px input limit, and
validates the returned PNG/JPEG/WebP bytes before saving them. The account ID
and API token are server-only. `CLOUDFLARE_API_KEY` is also accepted as an
alternative name for the API token.

NVIDIA uses **two models**, each with its own key so they can live on different
NVIDIA accounts:

| Role   | Default model                          | Key                |
| ------ | -------------------------------------- | ------------------ |
| Create | `black-forest-labs/flux.1-dev`         | `IMAGE_GENERATION` |
| Edit   | `black-forest-labs/flux.1-kontext-dev` | `IMAGE_EDITING`    |

OpenRouter image generation uses the official `@openrouter/sdk` client and
defaults to `black-forest-labs/flux-3-image-klein`. Override it with
`OPENROUTER_IMAGE_MODEL`. Editing keeps the previous default
`google/gemini-nano-banana-3`; an existing custom `OPENROUTER_IMAGE_MODEL` still
applies to editing unless you set `OPENROUTER_IMAGE_EDIT_MODEL` independently.
The SDK requests a signed URL, which
Proxima downloads and validates on the server before storing the picture. If
OpenRouter returns inline `b64Json` instead, that path is supported too.

The app sends the source picture inline as a `data:` URL. **NVIDIA’s hosted
Kontext preview currently documents only predefined example images, not arbitrary
uploads** ([API reference](https://build.nvidia.com/black-forest-labs/flux_1-kontext-dev/apireference)).
An editing key alone does not remove that restriction. For your own images,
use OpenAI (`IMAGE_PROVIDER="openai"` and `OPENAI_API_KEY`) or configure a
self-hosted NVIDIA Kontext NIM: set `IMAGE_EDITING_URL` to its full inference
URL (for example, `https://your-nim.example/v1/infer`) and `IMAGE_EDITING` to
a credential accepted by that server. The server must be reachable from the
application. FLUX.1 dev is text-to-image in base mode; the sample code for it
does not edit an image. Leave `IMAGE_EDITING` empty to reuse
`IMAGE_GENERATION` when both models are on one account. Override either model
with `IMAGE_GENERATION_MODEL` / `IMAGE_EDITING_MODEL`.

With `auto`, configured real engines are tried in order: **Cloudflare → Pollinations → Cosmos3 Nano → OpenRouter Images → NVIDIA → OpenAI** (or keyless Pollinations Classic when no keys are configured). With `cloudflare`, Cloudflare is used exclusively; with `cosmos`, Cosmos3 Nano is tried first, then Pollinations, OpenRouter Images, and keyless Pollinations Classic. Cosmos3 Nano needs Public API Endpoints enabled for `nvidia/cosmos3-nano` in NVIDIA Build; the Playground can work with the same key while the hosted API still returns HTTP 404. The studio error lists sanitized per-engine HTTP statuses when every engine fails.
The offline preview is used only if no real engine is configured (or you explicitly
select `mock`). Errors are shown when configured engines fail, so a bad key is
not silently replaced by a fake picture. NVIDIA’s hosted FLUX.1 dev API documents
only 1024 × 1024 output; other studio sizes produce a square with that engine.

### Adding the keys

```bash
# Add these server-side in .env.local, or in Vercel Environment Variables.
# Cloudflare Workers AI: account ID and a token with Workers AI permission.
CLOUDFLARE_ACCOUNT_ID="…"
CLOUDFLARE_API_TOKEN="…"
# CLOUDFLARE_API_KEY="…"             # alternative token name
# CLOUDFLARE_IMAGE_MODEL="@cf/black-forest-labs/flux-2-klein-4b"
# Pollinations: a server-side secret key (sk_), with model access and credits.
# This is also used by Pollinations speech when enabled.
POLLINATIONS_API_KEY="sk_…"
# POLLINATIONS_IMAGE_MODEL="black-forest-labs/flux.1-schnell"
# POLLINATIONS_EDIT_MODEL="black-forest-labs/flux.2-klein-4b"
# NVIDIA FLUX — use fresh keys; do not commit or share them.
IMAGE_GENERATION="nvapi-…"
IMAGE_EDITING="nvapi-…"
# IMAGE_GENERATION_MODEL="black-forest-labs/flux.1-dev"
# IMAGE_EDITING_MODEL="black-forest-labs/flux.1-kontext-dev"
# IMAGE_EDITING_URL="https://your-nim.example/v1/infer" # optional self-hosted Kontext

# OpenAI (the other create + edit engine)
OPENAI_API_KEY="sk-…"
OPENAI_IMAGE_MODEL="gpt-image-1"

# OpenRouter SDK images (the same server-side key as OpenRouter coding)
# OPENROUTER_API_KEY="sk-or-…"
# OPENROUTER_IMAGE_MODEL="black-forest-labs/flux-3-image-klein"
# OPENROUTER_IMAGE_EDIT_MODEL="google/gemini-nano-banana-3"

# Optional
IMAGE_PROVIDER="auto"
IMAGE_TIMEOUT_MS="90000"
IMAGE_SIGNING_SECRET=""              # defaults to AUTH_SECRET
```

Server provider keys are read on the server only, never logged, and never sent to the browser.
With no `IMAGE_PROVIDER` setting, existing keyed deployments keep `auto`; a fresh
unconfigured deployment defaults to `cloudflare` and reports its missing credentials.
Set `IMAGE_PROVIDER="auto"` to try Cloudflare first when configured, then the other
engines. Set `IMAGE_PROVIDER="cloudflare"` to use Cloudflare exclusively; explicit
`mock`, `pollinations`, `openrouter`, `nvidia`, or `openai` selections also override
automatic selection. Restart locally or redeploy on Vercel after changes.
The status page reports configuration only, not whether Cloudflare or NVIDIA accepts the keys.

### How editing gets your picture

Pollinations receives the original PNG/JPEG/WebP bytes as a multipart upload to
`/v1/images/edits`; creation uses `/v1/images/generations`. No image or key is
put in a URL. Edits resize requested output dimensions to the default model's
supported range. The strength slider is not supported by this provider. Models,
key permissions, available credits, and pricing can change; see the
[Pollinations API documentation](https://github.com/pollinations/pollinations/blob/main/APIDOCS.md).
A `pk_` app key does not authenticate server requests; use a secret `sk_` key.

NVIDIA FLUX.1 Kontext and OpenAI receive the picture bytes directly
(Kontext as an inline `data:` URL, OpenAI as an upload), without exposing
`/api/images/:id` to the internet. NVIDIA’s hosted preview has the input
restriction described above; self-hosted Kontext supports real image inputs. A short-lived signed
`/api/images/:id/source` link remains available for future engines that fetch
the source by URL.

## Let the chat _see_ pictures

Attached pictures go straight to the AI. The default model,
`nvidia/nemotron-3.5-super-vl-120b-a12b`, reads images natively — OCR,
screenshots, UI state, charts, tables and document page images — in the same
request that writes the answer, using the one `NVIDIA_API_KEY`. No second model,
separate key or extra description step is needed.

For follow-up questions, the app sends the pictures from the most recent
image-bearing user turn in the current conversation's recent history window to
the configured AI provider again, even if the new message does not attach a
picture. This lets the reader inspect details not mentioned in its earlier
answer, but adds latency and provider usage. New attachments take precedence;
older image turns outside the window are not recalled. If a picture was deleted
or the reader is unavailable, reattach it or restore the reader as appropriate.

Temporary chat keeps the conversation and image references only in the browser;
existing picture uploads themselves are still stored in the account's image
library and can be deleted from the studio. Guests cannot attach pictures.

If you switch `NVIDIA_MODEL` to a text-only model, you can optionally keep a
picture reader (still on the same `NVIDIA_API_KEY`):

```bash
NVIDIA_VISION_MODEL="nvidia/nemotron-3-nano-omni-30b-a3b-reasoning"
# Turn the fallback reader off (default):
NVIDIA_VISION_MODEL="off"
```

Omni, "vision", "vl" and "llava" model names are recognised automatically for
native image passing; add `NVIDIA_VISION="true"` for a model whose name does
not say so. NVIDIA's chat endpoint takes images, not raw PDF files — attach a
screenshot or page image for a PDF.

## Limits

| Thing                         | Limit                      |
| ----------------------------- | -------------------------- |
| Pictures per message          | 4                          |
| File you can pick             | 12 MB (shrunk to ≤1280 px) |
| Stored per picture            | 4 MB                       |
| Prompt for creating / editing | 1000 characters            |
| AI pictures per minute        | 6                          |
| Pictures kept per account     | 120 (oldest removed first) |
| Accepted upload types         | PNG, JPEG, WebP            |

## Adding another engine

1. Copy `src/lib/image/providers/nvidia.ts` to `providers/my-engine.ts`.
2. Return `{ bytes, mime, width, height }` from `generate` (and `edit` if the
   service supports it). Throw `ImageProviderError` with a `code` on failure.
3. Register it in `src/lib/image/index.ts` and in `KNOWN_IMAGE_PROVIDERS`
   (`src/lib/image/settings.ts`).
4. Set `IMAGE_PROVIDER=my-engine`.

## Privacy

- A picture is visible only to the account that uploaded or created it.
- `GET /api/images/:id` is owner-only and cacheable privately for a year (the
  bytes for an id never change).
- SVG previews are served with a locked-down `Content-Security-Policy` and
  `sandbox`, so even opened in their own tab they can't run anything.
- Deleting a chat does not delete its pictures; delete them in the studio, or
  delete the account (that removes everything).
