import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { z } from "zod";

const STATE_COOKIE_NAME = "proxima_github_connector_oauth";
const STATE_TTL_MS = 10 * 60 * 1000;

const statePayloadSchema = z.object({
  userId: z.string().min(1).max(128),
  returnTo: z.string().min(1).max(512),
  redirectUri: z.string().url().max(2048),
  nonce: z.string().min(32).max(128),
  exp: z.number().int().positive(),
});

export type GithubOAuthStatePayload = z.infer<typeof statePayloadSchema>;

function encryptionKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for GitHub connector tokens.");
  return createHash("sha256").update(`proxima/github-connector/v1:${secret}`).digest();
}

function stateSignature(value: string): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for GitHub OAuth state.");
  return createHmac("sha256", secret).update(value).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Encrypt a GitHub credential with authenticated AES-256-GCM. */
export function encryptGithubSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/** Decrypt a value produced by encryptGithubSecret; never log the plaintext. */
export function decryptGithubSecret(value: string): string {
  const [version, ivEncoded, tagEncoded, dataEncoded, ...rest] = value.split(".");
  if (version !== "v1" || !ivEncoded || !tagEncoded || !dataEncoded || rest.length > 0) {
    throw new Error("Invalid encrypted GitHub credential.");
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivEncoded, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagEncoded, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataEncoded, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt the GitHub credential. Reconnect GitHub.");
  }
}

/** Create a random OAuth state plus a signed, HTTP-only cookie payload. */
export function createGithubOAuthState(
  userId: string,
  returnTo: string,
  redirectUri: string,
): { state: string; cookieValue: string } {
  const payload: GithubOAuthStatePayload = {
    userId,
    returnTo,
    redirectUri,
    nonce: randomBytes(32).toString("base64url"),
    exp: Date.now() + STATE_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return { state: payload.nonce, cookieValue: `${body}.${stateSignature(body)}` };
}

/** Verify the callback state, its expiry, and the signed user/return metadata. */
export function verifyGithubOAuthState(
  state: string,
  cookieValue: string | undefined,
  userId: string,
): GithubOAuthStatePayload | null {
  if (!cookieValue) return null;
  const separator = cookieValue.lastIndexOf(".");
  if (separator < 1) return null;
  const body = cookieValue.slice(0, separator);
  const signature = cookieValue.slice(separator + 1);
  if (!safeEqual(signature, stateSignature(body))) return null;
  try {
    const parsed = statePayloadSchema.safeParse(
      JSON.parse(Buffer.from(body, "base64url").toString("utf8")),
    );
    if (!parsed.success || parsed.data.exp <= Date.now()) return null;
    if (parsed.data.userId !== userId || !safeEqual(parsed.data.nonce, state)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export const githubOAuthStateCookie = {
  name: STATE_COOKIE_NAME,
  maxAge: STATE_TTL_MS / 1000,
} as const;
