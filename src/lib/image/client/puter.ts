"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { shrinkImageFile } from "@/lib/chat/client/images";
import { IMAGE_LIMITS } from "../limits";

/** A browser-generated picture, ready to be validated and stored by Proxima. */
export type PuterImageResult = {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
};

export type PuterImageRequest = {
  prompt: string;
  width: number;
  height: number;
  /** A same-origin upload, data URI, or Blob used for image-to-image editing. */
  inputImage?: Blob | string;
  /** Optional edit strength for Puter providers that support it. */
  strength?: number;
  signal?: AbortSignal;
};

type PuterErrorShape = { code?: unknown; errorCode?: unknown; message?: unknown };

/** Keep upstream Puter details out of the UI while still explaining auth/balance failures. */
export function puterImageErrorMessage(error: unknown): string {
  const shaped = error as PuterErrorShape | null;
  const code = typeof shaped?.code === "string" ? shaped.code : shaped?.errorCode;
  if (code === "insufficient_funds") {
    return "Your Puter balance is too low for this image. Add funds or try the server image engine.";
  }
  if (code === "access_denied") {
    return "Puter couldn't access that picture. Try uploading it again.";
  }
  if (code === "prompt_required") return "Describe the picture you want first.";
  return "Puter couldn't create the image. Try again, or use the server image engine.";
}

async function loadPuter() {
  if (typeof window === "undefined") throw new Error("Puter.js runs in the browser.");
  // Lazy loading keeps Puter's large SDK out of the initial chat bundle.
  const { puter } = await import("@heyputer/puter.js");
  return puter;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : new DOMException("Request was cancelled", "AbortError");
}

async function waitForImage(image: HTMLImageElement): Promise<void> {
  if (image.complete && (image.naturalWidth || image.width)) return;
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("The image took too long to load.")), 30_000);
    image.addEventListener("load", () => {
      window.clearTimeout(timer);
      resolve();
    }, { once: true });
    image.addEventListener("error", () => {
      window.clearTimeout(timer);
      reject(new Error("The image couldn't be read."));
    }, { once: true });
  });
}

/**
 * Puter can return either a data URI or a temporary hosted URL. Fetch the
 * bytes when possible; the canvas fallback also works for a loaded image that
 * is not CORS-readable. The result is always reduced to a safe upload size.
 */
async function imageToBlob(image: HTMLImageElement): Promise<Blob> {
  const src = image.src;
  if (!src) throw new Error("Puter returned an empty image.");

  if (src.startsWith("data:")) {
    const response = await fetch(src);
    if (response.ok) return response.blob();
  }

  try {
    const response = await fetch(src, { mode: "cors" });
    if (response.ok) return await response.blob();
  } catch {
    // A canvas can still read an image that was loaded with CORS enabled.
  }

  await waitForImage(image);
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;
  if (!width || !height) throw new Error("Puter returned an invalid image.");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn't prepare that image.");
  context.drawImage(image, 0, 0, width, height);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Puter returned an unreadable image."));
    }, "image/webp", 0.92);
  });
}

/**
 * Generate or edit with Puter.js. Editing uses `input_image`, which Puter
 * supports for image-to-image requests; no OpenRouter model is involved.
 */
export async function generateWithPuter(request: PuterImageRequest): Promise<PuterImageResult> {
  const prompt = request.prompt.replace(/\s+/g, " ").trim();
  if (!prompt) throw new Error("Describe the picture you want first.");
  if (prompt.length > IMAGE_LIMITS.promptMax) {
    throw new Error(`Keep the prompt under ${IMAGE_LIMITS.promptMax} characters.`);
  }
  throwIfAborted(request.signal);

  const puter = await loadPuter();
  const image = await puter.ai.txt2img({
    prompt,
    width: request.width,
    height: request.height,
    ...(request.inputImage
      ? {
          input_image: request.inputImage,
          ...(request.inputImage instanceof Blob && request.inputImage.type
            ? { input_image_mime_type: request.inputImage.type }
            : {}),
        }
      : {}),
    ...(request.strength !== undefined ? { strength: request.strength } : {}),
  });
  throwIfAborted(request.signal);

  const blob = await imageToBlob(image);
  throwIfAborted(request.signal);
  const shrunk = await shrinkImageFile(blob, "webp");
  return { dataUrl: shrunk.dataUrl, width: shrunk.width, height: shrunk.height, bytes: shrunk.bytes };
}
