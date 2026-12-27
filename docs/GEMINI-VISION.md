# Optional Gemini vision reader

Proxima can use **Gemini 3.1 Flash-Lite only to read attached pictures**. It does not replace the text or coding engine.

```text
browser → Proxima server → Gemini (picture description)
                         → NVIDIA/OpenRouter (answer using that description)
```

## Configure your key

1. Create a key in [Google AI Studio](https://aistudio.google.com/apikey).
2. Follow Google's [API key security documentation](https://ai.google.dev/gemini-api/docs/api-key): keep the key server-side and restrict it to the Gemini API where possible.
3. Add the key to `.env.local` or Vercel; never commit it or paste it into chat.

For local development, keep `AI_PROVIDER` unchanged (`nvidia` or your existing provider) and add:

```bash
GEMINI_API_KEY=""
GEMINI_VISION_MODEL="gemini-3.1-flash-lite"
```

Fill in the key locally. `GOOGLE_API_KEY` is also supported and takes precedence if both names are set.

On Vercel, open **Project → Settings → Environment Variables**, add `GEMINI_API_KEY` as a sensitive variable for the environments you use, optionally add `GEMINI_VISION_MODEL`, and redeploy. Do **not** set `AI_PROVIDER=gemini`; Gemini is a vision reader, not a selectable main provider in this integration.

## Behavior

- Text-only chats do not call Gemini and do not consume its request quota.
- When pictures are attached, Gemini returns a description. Proxima sends that description to the existing engine and removes the original image bytes before the engine call.
- If Gemini cannot read the picture, Proxima reports a vision error instead of silently sending the picture into the same failing engine path.
- The default model is `gemini-3.1-flash-lite`; override it with `GEMINI_VISION_MODEL` if needed.
- Free-tier request limits vary by Google project and model. Check **AI Studio → Rate limits** for the exact allowance.

## Offline checks

The integration tests use fake clients and mocked HTTP responses; they do not consume your quota:

```bash
npx vitest run src/lib/ai/providers/gemini.test.ts src/lib/setup-check.test.ts
npm run typecheck
```

A live picture test still requires your real key and should be done after adding it to the deployment environment.
