/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import {
  DEFAULT_NVIDIA_FAST_MODEL,
  DEFAULT_NVIDIA_MAX_TOKENS,
  DEFAULT_NVIDIA_MODEL,
  DEFAULT_NVIDIA_VISION_MODEL,
  resolveAiSettings,
  resolveNvidiaSettings,
} from "./settings";

describe("resolveAiSettings", () => {
  it("defaults to NVIDIA", () => {
    expect(resolveAiSettings({})).toEqual({ id: "nvidia" });
    expect(resolveAiSettings({ AI_PROVIDER: " NVIDIA " }).id).toBe("nvidia");
  });

  it("understands mock", () => {
    expect(resolveAiSettings({ AI_PROVIDER: "mock" })).toEqual({ id: "mock" });
  });

  it("treats removed render/sujan-core values as misconfigured and falls back to default", () => {
    for (const value of ["render", "Sujan-Core", "https://my-ai.example.com/chat"]) {
      const result = resolveAiSettings({ AI_PROVIDER: value });
      expect(result.id).toBe("nvidia");
      expect(result.warning).toContain("removed Render/Sujan-Core API");
    }
  });

  it("never breaks on an unknown name", () => {
    const unknown = resolveAiSettings({ AI_PROVIDER: "gpt" });
    expect(unknown).toMatchObject({ id: "nvidia" });
    expect(unknown.warning).toContain('"gpt" is unknown');
    expect(unknown.warning).not.toContain("did you mean");
  });

  it("suggests the correct spelling for common typos", () => {
    const typo = resolveAiSettings({ AI_PROVIDER: "nvdia" });
    expect(typo.id).toBe("nvidia");
    expect(typo.warning).toContain('did you mean AI_PROVIDER="nvidia"');
    expect(typo.warning).toContain('"nvdia" is unknown');
  });
});

describe("resolveNvidiaSettings", () => {
  it("uses the documented defaults", () => {
    const settings = resolveNvidiaSettings({ NVIDIA_API_KEY: "nvapi-abc" });
    expect(settings.model).toBe(DEFAULT_NVIDIA_MODEL);
    expect(settings.maxTokens).toBe(DEFAULT_NVIDIA_MAX_TOKENS);
    expect(settings.enableThinking).toBe(true);
    expect(settings.reasoningBudget).toBe(2048);
    expect(settings.baseURL).toBe("https://integrate.api.nvidia.com/v1");
    expect(settings.firstTokenTimeoutMs).toBe(45_000);
    expect(settings.visionModel).toBe(DEFAULT_NVIDIA_VISION_MODEL);
    expect(settings.fastModel).toBe(DEFAULT_NVIDIA_FAST_MODEL);
    // One key covers text, Fast mode and pictures. Extra legacy keys are ignored.
    expect(
      resolveNvidiaSettings({
        NVIDIA_API_KEY: "nvapi-one",
        NVIDIA_VISION_API_KEY: "nvapi-old-separate",
      }).apiKey,
    ).toBe("nvapi-one");
  });

  it("can disable or override the fast model", () => {
    expect(resolveNvidiaSettings({ NVIDIA_FAST_MODEL: "off" }).fastModel).toBe("");
    expect(resolveNvidiaSettings({ NVIDIA_FAST_MODEL: "nvidia/custom-fast" }).fastModel).toBe(
      "nvidia/custom-fast",
    );
    expect(
      resolveNvidiaSettings({ NVIDIA_MODEL: "nvidia/same", NVIDIA_FAST_MODEL: "nvidia/same" })
        .fastModel,
    ).toBe("");
  });

  it("can read pictures with a different vision model, or turn the reader off", () => {
    expect(resolveNvidiaSettings({ NVIDIA_VISION_MODEL: "meta/custom-vl" }).visionModel).toBe(
      "meta/custom-vl",
    );
    for (const off of ["off", "none", "false", "0", " OFF "]) {
      expect(resolveNvidiaSettings({ NVIDIA_VISION_MODEL: off }).visionModel).toBe("");
    }
  });

  it("reads every value from the environment", () => {
    const settings = resolveNvidiaSettings({
      NVIDIA_API_KEY: "nvapi-abc",
      NVIDIA_MODEL: "nvidia/custom",
      NVIDIA_MAX_TOKENS: "1024",
      NVIDIA_ENABLE_THINKING: "false",
      NVIDIA_TIMEOUT_MS: "12000",
      NVIDIA_BASE_URL: "https://example.test/v1",
    });
    expect(settings).toMatchObject({
      model: "nvidia/custom",
      maxTokens: 1024,
      enableThinking: false,
      firstTokenTimeoutMs: 12_000,
      baseURL: "https://example.test/v1",
    });
  });
});
