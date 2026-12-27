/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CodeBlock, classifyShellLines } from "./code-block";

describe("classifyShellLines", () => {
  it("splits a $ prompt session into command and output", () => {
    const lines = classifyShellLines("$ npm run dev\nready in 300ms");
    expect(lines[0]).toEqual({ kind: "cmd", glyph: "$", text: "npm run dev" });
    expect(lines[1]).toEqual({ kind: "out", text: "ready in 300ms" });
  });

  it("splits user@host:path prompts into their pieces", () => {
    const [line] = classifyShellLines("sujan@mbp:~/proj$ ls -la");
    expect(line).toEqual({
      kind: "cmd",
      userHost: "sujan@mbp",
      path: ":~/proj",
      glyph: "$",
      text: "ls -la",
    });
  });

  it("keeps indented continuations with their command", () => {
    const lines = classifyShellLines("$ docker run \\\n    --rm img\npulling done");
    expect(lines[1].kind).toBe("cmd");
    expect(lines[2]).toEqual({ kind: "out", text: "pulling done" });
  });

  it("does not mistake prices in output for prompts", () => {
    const lines = classifyShellLines("$ cart total\n$5.00");
    expect(lines[1]).toEqual({ kind: "out", text: "$5.00" });
  });

  it("treats promptless scripts as all-command lines", () => {
    const lines = classifyShellLines("npm install\nnpm run build");
    expect(lines.every((line) => line.kind === "cmd")).toBe(true);
    expect(lines[0]).toEqual({ kind: "cmd", glyph: "", text: "npm install" });
  });

  it("marks shell comments", () => {
    const [line] = classifyShellLines("# install deps\nnpm ci");
    expect(line).toEqual({ kind: "comment", text: "# install deps" });
    expect(lines_kinds(classifyShellLines("npm ci"))).toEqual(["cmd"]);
  });

  it("recognizes Windows-style prompts", () => {
    const [line] = classifyShellLines("C:\\Users\\sujan>dir");
    expect(line.kind).toBe("cmd");
    if (line.kind === "cmd") {
      expect(line.glyph).toBe(">");
      expect(line.text).toBe("dir");
    }
  });
});

function lines_kinds(lines: ReturnType<typeof classifyShellLines>) {
  return lines.map((line) => line.kind);
}

describe("<CodeBlock /> shell rendering", () => {
  it("renders bash as terminal lines with a coloured prompt", () => {
    const { container } = render(<CodeBlock code={"$ ls -la\ntotal 0"} language="bash" />);
    expect(container.querySelector(".code-shell")).not.toBeNull();
    expect(container.querySelector(".shell-prompt-glyph")?.textContent).toContain("$");
    expect(container.querySelector(".shell-cmd")?.textContent).toBe("ls -la");
    expect(container.querySelector(".shell-out")?.textContent).toBe("total 0");
    expect(screen.getByText("Bash")).toBeTruthy();
  });

  it("uses the terminal treatment for sh aliases too", () => {
    const { container } = render(<CodeBlock code="$ pwd" language="sh" />);
    expect(container.querySelector(".code-shell")).not.toBeNull();
    expect(container.querySelector(".shell-cmd")?.textContent).toBe("pwd");
  });

  it("keeps non-shell code blocks on the normal surface", () => {
    const { container } = render(<CodeBlock code="const a = 1;" language="js" live />);
    expect(container.querySelector(".code-shell")).toBeNull();
    expect(screen.getByText("const a = 1;")).toBeTruthy();
  });
});
