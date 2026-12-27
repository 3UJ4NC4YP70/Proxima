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
 * Nothing here includes the prompt, a key or an upstream URL.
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
        "Couldn't reach the image engine. Check the server's image settings (docs/IMAGES.md).",
      );
    case "upstream": {
      // When several engines were tried, never let the last one's generic
      // status hide the actionable causes from the earlier attempts.
      if (error.failures) {
        const hints: string[] = [];
        if (/cosmos: HTTP 404/.test(error.failures))
          hints.push("enable Public API Endpoints for nvidia/cosmos3-nano in NVIDIA Build");
        if (/pollinations: HTTP 402/.test(error.failures))
          hints.push("add budget at enter.pollinations.ai");
        if (/openrouter: HTTP 401/.test(error.failures))
          hints.push("replace the invalid OPENROUTER_API_KEY");
        if (/cloudflare: HTTP (401|403)/.test(error.failures))
          hints.push("check CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN");
        if (/cloudflare: HTTP 429/.test(error.failures))
          hints.push("check the Cloudflare Workers AI quota or retry later");
        if (/pollinations-classic: HTTP (429|503)/.test(error.failures))
          hints.push("wait a moment for the free fallback");
        return new ApiError(
          502,
          "image_upstream",
          `No image engine succeeded (${error.failures}).` +
            (hints.length ? ` To fix: ${hints.join("; ")}.` : ""),
        );
      }
      return new ApiError(
        502,
        "image_upstream",
        error.status === 404
          ? /cosmos: HTTP 404/.test(error.failures ?? "")
            ? "Cosmos3 Nano is not enabled for this NVIDIA account yet (HTTP 404). Enable Public API Endpoints for nvidia/cosmos3-nano in NVIDIA Build, then try again."
            : "The image provider could not find the requested model or endpoint (HTTP 404). Check the provider and model settings."
          : error.status === 402
            ? "The fallback image service is out of credits or in its free-tier wait window (HTTP 402). Add a budget at enter.pollinations.ai or wait about 45 seconds and retry."
            : error.status === 401 || error.status === 403 || error.status === 429
              ? "The image service refused the request (key or rate limit). Check the configured image provider key and permissions, or try again in a minute."
              : "The image engine had a problem. Please try again.",
      );
    }
    case "unsupported_source":
      return new ApiError(422, "image_edit_input", "Please use a PNG, JPEG or WebP image for this edit.");
    case "edit_input":
      return new ApiError(
        422,
        "image_edit_input",
        "The image engine rejected this prompt or media (safety screening or an unsupported input). Try a different prompt or image, or configure Pollinations / OpenAI — see docs/IMAGES.md.",
      );
    case "unsupported":
      return new ApiError(
        422,
        "image_unsupported",
        "This engine can't edit pictures. Configure Pollinations, NVIDIA editing, or OpenAI — see docs/IMAGES.md.",
      );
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
