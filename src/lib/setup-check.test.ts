/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/ // @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const count = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: { user: { count: () => count() } } }));

const { codingEngineStatus, imageEngineStatus, pictureReaderStatus, runSetupCheck } =
  await import("./setup-check");

const GOOD = {
  AUTH_SECRET: "x".repeat(44),
  AUTH_GOOGLE_ID: "123-abc.apps.googleusercontent.com",
  AUTH_GOOGLE_SECRET: "GOCSPX-test",
  DATABASE_URL: "postgresql://u:p@ep-x-pooler.neon.tech/db",
  // The AI engine check only talks to the network once a key is configured.
  NVIDIA_API_KEY: "nvapi-test-key",
};

/**
 * OpenAI-compatible streaming reply — exactly what the NVIDIA provider's SDK
 * (chat.completions.create with stream: true) parses. A plain JSON body makes
 * the SDK fail before any delta is produced, which the provider reports as an
 * incomplete stream instead of a successful answer.
 */
function aiReplyOk(): Response {
  const events = [
    { choices: [{ index: 0, delta: { role: "assistant", content: "ok" }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
  ];
  const body = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

/**
 * One stable fetch spy for the whole file. The OpenAI client captures
 * `globalThis.fetch` the first time it is constructed, so installing a fresh
 * spy per test would leave later tests calling the previous (restored) one.
 * Tests swap behaviour by reassigning this handler instead.
 */
let handleFetch: (input: unknown) => Response | Promise<Response>;

const fetchSpy = vi
  .spyOn(globalThis, "fetch")
  .mockImplementation(async (input) => handleFetch(input));

/** Fake network: Google answers with `error`, the AI answers with `ai` (an SSE reply or a status code). */
function googleReplies(error: string, ai: string | number = "ok") {
  handleFetch = async (input) => {
    if (String(input).includes("oauth2.googleapis.com")) return Response.json({ error }, { status: 400 });
    return typeof ai === "number" ? new Response("down", { status: ai }) : aiReplyOk();
  };
  return fetchSpy;
}
const byName = (checks: { name: string; ok: boolean; detail: string }[], name: string) =>
  checks.find((check) => check.name === name)!;

describe("runSetupCheck", () => {
  beforeEach(() => {
    for (const [key, value] of Object.entries(GOOD)) vi.stubEnv(key, value);
    count.mockReset();
    count.mockResolvedValue(1);
    // Default: the AI answers properly; tests override via googleReplies().
    handleFetch = async () => aiReplyOk();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    // The fetch spy intentionally survives: the cached OpenAI client holds a
    // direct reference to it for the lifetime of this test file.
  });

  it("passes when Google accepts the keys and the database works", async () => {
    const fetchSpy = googleReplies("invalid_grant");
    const result = await runSetupCheck("https://proxima.vercel.app");
    expect(result.ok).toBe(true);
    const googleCall = fetchSpy.mock.calls.find(([url]) => String(url).includes("googleapis"))!;
    const body = new URLSearchParams(String(googleCall[1]!.body));
    expect(body.get("redirect_uri")).toBe("https://proxima.vercel.app/api/auth/callback/google");
    expect(byName(result.checks, "Google redirect URI to add").detail).toContain(
      "https://proxima.vercel.app/api/auth/callback/google",
    );
  });

  it("explains a wrong Google secret without revealing it", async () => {
    googleReplies("invalid_client");
    const result = await runSetupCheck("https://proxima.vercel.app");
    expect(result.ok).toBe(false);
    const google = byName(result.checks, "Google accepts the ID + secret");
    expect(google.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("GOCSPX-test");
    expect(JSON.stringify(result)).not.toContain("u:p@");
  });

  it("reports missing tables and connection failures differently", async () => {
    googleReplies("invalid_grant");
    count.mockRejectedValueOnce(Object.assign(new Error("no table"), { code: "P2021" }));
    expect(byName((await runSetupCheck("https://a.b")).checks, "Database").detail).toContain("db:deploy");
    count.mockRejectedValueOnce(new Error("connect ECONNREFUSED"));
    expect(byName((await runSetupCheck("https://a.b")).checks, "Database").detail).toContain("POOLED");
  });

  it("flags missing keys", async () => {
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "");
    const result = await runSetupCheck("https://a.b");
    expect(byName(result.checks, "AUTH_SECRET").ok).toBe(false);
    expect(byName(result.checks, "AUTH_GOOGLE_SECRET").ok).toBe(false);
    expect(result.checks.some((check) => check.name === "Google accepts the ID + secret")).toBe(false);
  });

  it("surfaces a warning when AI_PROVIDER points to the removed Render API", async () => {
    vi.stubEnv("AI_PROVIDER", "https://sujancoreapi.onrender.com/chat");
    vi.stubEnv("NVIDIA_API_KEY", "");
    googleReplies("invalid_grant");
    const ai = byName((await runSetupCheck("https://a.b")).checks, "AI engine");
    expect(ai.ok).toBe(false);
    expect(ai.detail).toContain("removed Render/Sujan-Core API");
  });

  it("explains a broken AI server and the fake mock AI", async () => {
    googleReplies("invalid_grant", 500);
    const down = byName((await runSetupCheck("https://a.b")).checks, "AI engine");
    expect(down.ok).toBe(false);
    expect(down.detail).toContain("HTTP 500");

    vi.stubEnv("AI_PROVIDER", "mock");
    const mock = byName((await runSetupCheck("https://a.b")).checks, "AI engine");
    expect(mock.ok).toBe(false);
    expect(mock.detail).toContain("FAKE");
  });
});

describe("pictureReaderStatus", () => {
  it("shows the native multimodal model and the single key in the setup report", () => {
    const check = pictureReaderStatus({
      AI_PROVIDER: "nvidia",
      NVIDIA_API_KEY: "nvapi-test",
    });
    expect(check.ok).toBe(true);
    expect(check.detail).toContain("nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(check.detail).toContain("Natively handled");
    expect(check.detail).toContain("NVIDIA_API_KEY");
  });

  it("reports a custom fallback reader on the same key", () => {
    const check = pictureReaderStatus({
      AI_PROVIDER: "nvidia",
      NVIDIA_API_KEY: "nvapi-one",
      NVIDIA_VISION_API_KEY: "nvapi-ignored",
      NVIDIA_VISION_MODEL: "meta/custom-vl",
    });
    expect(check.detail).toContain("meta/custom-vl");
    expect(check.detail).toContain("NVIDIA_API_KEY");
    expect(check.detail).not.toContain("separate vision key");
  });

  it("explains when the reader is off, unused, or has no key", () => {
    expect(
      pictureReaderStatus({
        AI_PROVIDER: "nvidia",
        NVIDIA_API_KEY: "nvapi-test",
        NVIDIA_VISION_MODEL: "off",
      }).detail,
    ).toContain("Natively handled");
    expect(pictureReaderStatus({ AI_PROVIDER: "mock" }).detail).toContain("Not used");
    expect(pictureReaderStatus({ AI_PROVIDER: "nvidia" }).detail).toContain("NVIDIA_API_KEY");
  });

  it("reports the optional Gemini vision reader without exposing its key", () => {
    const check = pictureReaderStatus({
      AI_PROVIDER: "nvidia",
      NVIDIA_API_KEY: "nvapi-test",
      GEMINI_API_KEY: "gemini-secret-value",
    });
    expect(check.detail).toContain("gemini-3.1-flash-lite");
    expect(check.detail).toContain("GEMINI_API_KEY");
    expect(check.detail).not.toContain("gemini-secret-value");
  });
});

describe("imageEngineStatus", () => {
  it("names both models without printing either key", () => {
    const check = imageEngineStatus({
      IMAGE_GENERATION: "gen-secret-value",
      IMAGE_EDITING: "edit-secret-value",
    });
    expect(check.ok).toBe(true);
    expect(check.detail).toContain("black-forest-labs/flux.1-dev");
    expect(check.detail).toContain("black-forest-labs/flux.1-kontext-dev");
    expect(check.detail).not.toContain("gen-secret-value");
    expect(check.detail).not.toContain("edit-secret-value");
  });

  it("explains how to enable the studio when automatic mode is offline", () => {
    const check = imageEngineStatus({ IMAGE_PROVIDER: "auto" });
    expect(check.ok).toBe(true);
    expect(check.detail).toContain("IMAGE_GENERATION");
    expect(check.detail).toContain("IMAGE_EDITING");
  });

  it("reports Cloudflare credentials and model without exposing either value", () => {
    const configured = imageEngineStatus({
      IMAGE_PROVIDER: "cloudflare",
      CLOUDFLARE_ACCOUNT_ID: "account-secret-value",
      CLOUDFLARE_API_TOKEN: "token-secret-value",
    });
    expect(configured.detail).toContain("@cf/black-forest-labs/flux-2-klein-4b");
    expect(configured.detail).not.toContain("account-secret-value");
    expect(configured.detail).not.toContain("token-secret-value");

    const missing = imageEngineStatus({});
    expect(missing.detail).toContain("CLOUDFLARE_ACCOUNT_ID");
    expect(missing.detail).toContain("CLOUDFLARE_API_TOKEN");
  });

  it("reuses the generation key for editing when IMAGE_EDITING is empty", () => {
    const check = imageEngineStatus({ IMAGE_GENERATION: "gen" });
    expect(check.detail).toContain("black-forest-labs/flux.1-kontext-dev");
  });
});

describe("codingEngineStatus", () => {
  it("reports configuration without exposing the key or claiming a verified connection", () => {
    const configured = codingEngineStatus({ OPENROUTER_API_KEY: "sk-or-secret" });
    expect(configured.detail).toContain("65536");
    expect(configured.detail).toContain("not verified");
    expect(configured.detail).not.toContain("sk-or-secret");
    expect(codingEngineStatus({}).detail).toContain("OPENROUTER_API_KEY");
    expect(codingEngineStatus({ AI_PROVIDER: "mock", OPENROUTER_API_KEY: "sk-or-secret" }).detail).toContain(
      "Mock",
    );
  });
});
