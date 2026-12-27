/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { cleanEnvValue } from "@/lib/env-clean";

/**
 * Image settings — Cloudflare Workers AI only.
 *
 * Pictures are always created and edited with FLUX.2 [klein] 4B on
 * Cloudflare Workers AI. There is one engine and one model, and the model id
 * is fixed here in code — it is not read from the environment, so a stray
 * `*_IMAGE_MODEL` variable on the server can never send requests to a model
 * that does not exist.
 *
 * The server needs exactly two values:
 *
 *   CLOUDFLARE_ACCOUNT_ID   the account that owns the token
 *   CLOUDFLARE_API_TOKEN    a token with Workers AI permission
 *
 * Keys are only read inside the provider that needs them; they are never
 * returned from this module, logged, or sent to the browser.
 */
export const CLOUDFLARE_IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";

/** Cloudflare Workers AI uses an account ID and an API token, never a browser key. */
export const cloudflareAccountId = (env: Record<string, string | undefined> = process.env) =>
  cleanEnvValue(env.CLOUDFLARE_ACCOUNT_ID, "CLOUDFLARE_ACCOUNT_ID") ?? "";

export const cloudflareImageKey = (env: Record<string, string | undefined> = process.env) =>
  (cleanEnvValue(env.CLOUDFLARE_API_TOKEN, "CLOUDFLARE_API_TOKEN") ?? "").trim();

export const cloudflareImageConfigured = (env: Record<string, string | undefined> = process.env) =>
  Boolean(cloudflareAccountId(env) && cloudflareImageKey(env));

/** The one image model. Fixed in code on purpose; see the header above. */
export const cloudflareImageModel = () => CLOUDFLARE_IMAGE_MODEL;

/** How long to wait for an image before giving up (ms). */
export const imageTimeoutMs = (env: Record<string, string | undefined> = process.env) => {
  const value = Number(env.IMAGE_TIMEOUT_MS);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 180_000) : 90_000;
};

/**
 * A note the studio shows under a picture, when there is something honest to
 * say. Cloudflare does not watermark, so there is nothing to add today.
 */
export function imageWatermarkNote(): string | null {
  return null;
}
