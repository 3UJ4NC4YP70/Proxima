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

## The server image engine: Cloudflare Workers AI

Proxima first tries **Puter.js in the browser** for chat and Studio create/edit
requests. Puter may ask for its own sign-in or credits; Proxima does not add a
Puter API key to the app. When Puter is unavailable or the request fails, the
server engine below makes the request instead.

Puter can return either a data URI or a temporary hosted URL. Proxima reads the
bytes, shrinks the result, and saves it to the same private Postgres gallery as
server-generated pictures. It does not leave a temporary hosted URL in chat.
Saved image turns require a normal (not Temporary) chat.

Server-side creation and editing always use **Cloudflare Workers AI** with
[`@cf/black-forest-labs/flux-2-klein-4b`](https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/).
There is exactly one engine and one model: the model id is fixed in
`src/lib/image/settings.ts` and is **not** read from the environment, so no
server variable can point requests at a model that does not exist (that is what
a stray `*_IMAGE_MODEL` override used to cause — HTTP 404).

The REST request uses `multipart/form-data` (including for prompt-only
generation), with `prompt`, `width`, and `height`; edits add `input_image_0`.
Proxima resizes edit references to fit within 480×480, below Cloudflare's 512px
input limit, and validates the returned PNG/JPEG/WebP bytes before saving them.

Only two settings are needed, both server-only (never browser variables):

```bash
# Add these in .env.local, or in Vercel → Settings → Environment Variables.
CLOUDFLARE_ACCOUNT_ID="…"   # the account that owns the token (dash.cloudflare.com/<id>/…)
CLOUDFLARE_API_TOKEN="…"    # a token with Workers AI permission, created under that account

# Optional
IMAGE_TIMEOUT_MS="90000"
IMAGE_SIGNING_SECRET=""              # defaults to AUTH_SECRET
```

The account ID and the token must belong to the **same** Cloudflare account: a
mismatch is what Cloudflare answers with HTTP 404. Restart locally or redeploy
on Vercel after changing them — Vercel does not apply new variables to an
already-deployed build. The sign-in doctor at `/api/status?setup=1` reports the
fixed model and whether the two settings are present (never their values).

If the two settings are missing, requests fail with a clear “not configured”
error. There is no fallback engine and no offline preview to mask a bad key.

### How editing gets your picture

Cloudflare receives the reference as a multipart `input_image_0` upload (PNG,
converted server-side from PNG/JPEG/WebP sources). No image or key is put in a
URL. A short-lived signed `/api/images/:id/source` link remains available for
any future engine that fetches the source by URL.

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

Omni, “vision”, “vl” and “llava” model names are recognised automatically for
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

## Privacy

- A picture is visible only to the account that uploaded or created it.
- `GET /api/images/:id` is owner-only and cacheable privately for a year (the
  bytes for an id never change).
- Served pictures carry a locked-down `Content-Security-Policy` and `sandbox`,
  so even opened in their own tab they can't run anything.
- Deleting a chat does not delete its pictures; delete them in the studio, or
  delete the account (that removes everything).
