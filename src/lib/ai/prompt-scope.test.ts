/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { CODING_SYSTEM_PROMPT, SYSTEM_PROMPT, assembleChatBase } from "./prompt";
import { PROJECT_NAMING_POLICY, findAssistantBrandingLeaks } from "./prompt-scope";

describe("prompt scoping", () => {
  it("coding system prompt carries the naming policy and no identity facts", () => {
    expect(CODING_SYSTEM_PROMPT).toContain(PROJECT_NAMING_POLICY);
    expect(CODING_SYSTEM_PROMPT).not.toContain("You are Proxima (core");
    expect(CODING_SYSTEM_PROMPT).not.toContain("Current live age");
    expect(CODING_SYSTEM_PROMPT).not.toContain("supporting developer");
  });

  it("conversational assembly keeps identity; coding assembly isolates it", () => {
    const convo = assembleChatBase({ codingLike: false });
    expect(convo.base).toContain("Name: Proxima");
    expect(convo.base).toContain("Current live age");
    expect(convo.identitySection).toContain("Name: Proxima");

    const coding = assembleChatBase({ codingLike: true });
    expect(coding.identitySection).toBe("");
    expect(coding.base).not.toContain("Current live age");
    expect(coding.base).not.toContain("supporting developer");
    expect(coding.base).toContain("Project naming isolation (strict)");
    // Operational capabilities still ride along in coding contexts.
    expect(coding.base).toContain("real Linux shell");
    expect(coding.base).toContain("<proxima_cmd>");
  });

  it("conversational prelude still introduces Proxima", () => {
    expect(SYSTEM_PROMPT).toContain("You are Proxima (core");
    // Capability ownership: picture creation/editing is framed as HER ability.
    expect(SYSTEM_PROMPT).toContain("Never deny them, never call yourself text-only");
    expect(CODING_SYSTEM_PROMPT).toContain("Never deny them, never call yourself text-only");
  });
});

describe("findAssistantBrandingLeaks", () => {
  it("flags assistant branding in paths, identifiers and package names", () => {
    const leaks = findAssistantBrandingLeaks([
      { path: "src/proxima-dashboard/index.html" },
      { path: "src/app.js", text: "class ProximaDashboard {\n  render() {}\n}\n" },
      { path: "package.json", text: '{\n  "name": "@proxima/weather-app"\n}\n' },
      { path: "src/util.ts", text: "const proximaConfig = loadConfig();\n" },
    ]);
    expect(leaks.map((l) => l.reason)).toEqual([
      "assistant brand in file path",
      "assistant brand in declared identifier",
      "assistant brand in package name",
      "assistant brand in declared identifier",
    ]);
    expect(leaks[1]).toMatchObject({ path: "src/app.js", line: 1, match: "ProximaDashboard" });
  });

  it("passes ordinary task-named projects", () => {
    const leaks = findAssistantBrandingLeaks([
      { path: "weather-dashboard/index.html", text: "<h1>Weather Dashboard</h1>" },
      { path: "src/weather.ts", text: "export class WeatherDashboard {\n  fetchForecast() {}\n}\n" },
      { path: "scripts/report.py", text: "def build_report(rows):\n    return rows\n" },
      { path: "package.json", text: '{\n  "name": "invoice-tracker"\n}\n' },
    ]);
    expect(leaks).toEqual([]);
  });

  it("allows branding when explicitly requested or already the project's identity", () => {
    const files = [{ path: "proxima-weather/app.js", text: "class ProximaWeather {}\n" }];
    expect(findAssistantBrandingLeaks(files, { allowBranded: true })).toEqual([]);
    expect(findAssistantBrandingLeaks(files)).toHaveLength(2);
  });
});
