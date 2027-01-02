/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { ApiError } from "@/lib/api/http";
import { ImageProviderError } from "./types";

/**
 * Turns an engine failure into the friendly, typed error the studio shows.
 * Nothing here includes the prompt, a key or an upstream URL. The only
 * server engine is Cloudflare Workers AI, so the hints name its two
 * settings: CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.
 */
export function imageApiError(error: unknown): unknown {
  if (!(error instanceof ImageProviderError)) return error;
  switch (error.code) {
    case "timeout":
      return new ApiError(504, "image_timeout", "The image engine took too long. Please try again.");
    case "unavailable":
      return new ApiError(
        503,
        "image_unavailable",
        "Image generation isn't configured on the server. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (docs/IMAGES.md), then redeploy.",
      );
    case "upstream": {
      return new ApiError(
        502,
        "image_upstream",
        error.status === 404
          ? "Cloudflare Workers AI could not find the model or account (HTTP 404). Check that CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN on the server belong together."
          : error.status === 401 || error.status === 403
            ? "Cloudflare refused the request (HTTP " +
              error.status +
              "). Check that CLOUDFLARE_API_TOKEN belongs to CLOUDFLARE_ACCOUNT_ID and has Workers AI permission."
            : error.status === 429
              ? "Cloudflare Workers AI is rate limited or out of quota (HTTP 429). Wait a moment, or check the Cloudflare account quota, then try again."
              : error.status
                ? `The image engine had a problem (HTTP ${error.status}). Please try again.`
                : "The image engine had a problem. Please try again.",
      );
    }
    case "unsupported_source":
      return new ApiError(422, "image_edit_input", "Please use a PNG, JPEG or WebP image for this edit.");
    case "edit_input":
      return new ApiError(
        422,
        "image_edit_input",
        "The image engine rejected this prompt or media (safety screening or an unsupported input). Try a different prompt or a smaller PNG, JPEG or WebP source image.",
      );
    case "unsupported":
      return new ApiError(422, "image_unsupported", "That isn't supported by the image engine.");
    case "bad_response":
      return new ApiError(
        502,
        "image_bad_response",
        "The engine sent an unexpected answer. Please try again.",
      );
    case "aborted":
      return new ApiError(499, "aborted", "The request was cancelled.");
    default:
      return new ApiError(502, "image_failed", "The image engine failed. Please try again.");
  }
}
