/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { UiMessage } from "@/lib/chat/client/chat-state";
import { CodeBlock } from "./code-block";
import { Composer } from "./composer";
import { Markdown } from "./markdown";
import { MessageItem } from "./message-item";

const msg = (extra: Partial<UiMessage>): UiMessage => ({
  id: "m1",
  role: "assistant",
  content: "",
  attachments: null,
  latencyMs: null,
  complete: true,
  createdAt: "2026-11-19T10:00:00.000Z",
  ...extra,
});

describe("<Markdown /> safety", () => {
  it("never runs HTML or javascript: links from a reply", () => {
    const { container } = render(
      <Markdown
        content={
          'Hi <script>alert(1)</script> <img src=x onerror="alert(2)">\n\n[click](javascript:alert(3))'
        }
      />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    const link = screen.getByText("click").closest("a");
    expect(link?.getAttribute("href") ?? "").not.toMatch(/javascript:/i);
  });

  it("opens external links safely in a new tab", () => {
    render(<Markdown content="[Proxima](https://example.com)" />);
    const link = screen.getByRole("link", { name: "Proxima" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("renders GitHub-style tables and code blocks", () => {
    render(<Markdown content={"| a | b |\n|---|---|\n| 1 | 2 |\n\n```py\nprint(1)\n```"} />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Python")).toBeInTheDocument();
    expect(screen.getByText("print(1)")).toBeInTheDocument();
  });
});

describe("<CodeBlock />", () => {
  it("copies the exact code — quotes and all — with a real button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const code = `print("it's \`fine\`")`;
    render(<CodeBlock code={code} language="python" />);
    await userEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith(code);
    expect(await screen.findByRole("button", { name: "Code copied" })).toBeInTheDocument();
  });

  it("labels unknown languages as text", () => {
    render(<CodeBlock code="x" language="klingon" />);
    expect(screen.getByText("text")).toBeInTheDocument();
  });

  it("colours code once the block is complete", async () => {
    const { container } = render(<CodeBlock code="const a = 1;" language="js" />);
    await waitFor(() => expect(container.querySelector(".token.keyword")).not.toBeNull());
  });

  it("does not colour while still streaming", async () => {
    const { container } = render(<CodeBlock code="const a = 1;" language="js" live />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.querySelector(".token")).toBeNull();
  });
});

describe("<MessageItem />", () => {
  it("hides reply actions until the message is clicked, then toggles them", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const { container } = render(
      <MessageItem message={msg({ content: "Hello answer" })} onRetry={() => {}} canRetry />,
    );
    expect(await screen.findByText("Hello answer")).toBeInTheDocument();

    // Query the DOM directly: while hidden the row is inert/aria-hidden,
    // so accessibility queries would (correctly) not find the buttons.
    const copy = container.querySelector('button[aria-label="Copy reply"]');
    expect(copy).not.toBeNull();
    const row = copy!.parentElement!;
    expect(row).toHaveAttribute("aria-hidden", "true");
    expect(row.hasAttribute("inert")).toBe(true);

    // Clicking the message reveals the row; the buttons then work, and
    // clicking a button does not toggle the row closed again.
    fireEvent.click(screen.getByText("Hello answer"));
    expect(row).not.toHaveAttribute("aria-hidden", "true");
    expect(row.hasAttribute("inert")).toBe(false);
    fireEvent.click(copy!);
    expect(writeText).toHaveBeenCalledWith("Hello answer");
    expect(row).not.toHaveAttribute("aria-hidden", "true");

    // Clicking the message again hides them.
    fireEvent.click(screen.getByText("Hello answer"));
    expect(row).toHaveAttribute("aria-hidden", "true");
  });

  it("shows the new inline thinking viewport during a cold start", () => {
    const { container } = render(
      <MessageItem message={msg({ status: "streaming" })} onRetry={() => {}} canRetry />,
    );
    expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    expect(container.querySelector(".cognition-viewport")).not.toBeNull();
    expect(container.querySelector(".cognition-glyph")).not.toBeNull();
    expect(screen.queryByText(/connecting/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/waking up the engine/i)).not.toBeInTheDocument();
  });

  it("does not invent activity while waiting for a real event", () => {
    const { container } = render(
      <MessageItem
        message={msg({
          status: "streaming",
          complete: false,
          thinking: { status: "thinking", activities: [] },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(container.querySelector(".cognition-feed")).not.toBeNull();
    expect(container.querySelector(".cognition-feed__placeholder")).not.toBeNull();
    expect(container.querySelectorAll(".cognition-caption")).toHaveLength(0);
  });

  it.each(["thinking", "coding", "analyze"] as const)(
    "keeps the minimal thinking viewport in %s mode while waiting",
    (mode) => {
      const { container } = render(
        <MessageItem
          message={msg({ status: "streaming", complete: false, mode })}
          onRetry={() => {}}
          canRetry
        />,
      );
      expect(container.querySelector(".cognition-viewport")).not.toBeNull();
      expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    },
  );

  it("does not show thinking UI in Fast mode", () => {
    const { container } = render(
      <MessageItem
        message={msg({ status: "streaming", complete: false, mode: "fast" })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(container.querySelector(".cognition-viewport")).toBeNull();
    expect(screen.queryByText("Thinking...", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText("Responding...", { exact: true })).not.toBeInTheDocument();
  });

  it("keeps public snapshot summaries without rendering private reasoning", () => {
    const { container } = render(
      <MessageItem
        message={msg({
          status: "streaming",
          complete: false,
          thinking: { status: "thinking", summary: "Considering the options" },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(container.querySelector(".cognition-feed")?.textContent).toContain(
      "Considering the options",
    );
    expect(container.querySelector(".cognition-viewport")?.textContent).not.toContain(
      "Private chain of thought",
    );
    expect(screen.queryByText("Private chain of thought")).not.toBeInTheDocument();
    expect(container.querySelector(".dream-thinking")).toBeNull();
  });

  it("shows an image skeleton instead of Thinking while a picture is being created", () => {
    const { container } = render(
      <MessageItem
        message={msg({
          status: "streaming",
          complete: false,
          imagePending: { width: 1024, height: 768 },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.getByLabelText("Creating your image")).toBeInTheDocument();
    expect(screen.getByText("Creating your image…")).toBeInTheDocument();
    expect(container.querySelector(".skeleton")).not.toBeNull();
    expect(container.querySelector(".image-skeleton")).not.toBeNull();
    expect(container.querySelector(".image-skeleton__bar")).not.toBeNull();
    expect(screen.queryByText("Thinking...", { exact: true })).toBeNull();
    expect(screen.queryByText(/you can stop without leaving/i)).toBeNull();
  });

  it("replaces the waiting state with the reply text and leaves no filler text behind", async () => {
    render(
      <MessageItem
        message={msg({ status: "streaming", content: "Here is the first word." })}
        onRetry={() => {}}
        canRetry
      />,
    );
    // Markdown loads lazily, so wait for the words themselves to land.
    expect(await screen.findByText("Here is the first word.")).toBeInTheDocument();
    expect(screen.queryByText(/thought for/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/still working/i)).not.toBeInTheDocument();
  });

  it("keeps the waiting header quiet without an elapsed-time control", () => {
    const { container } = render(
      <MessageItem message={msg({ status: "streaming", complete: false })} onRetry={() => {}} canRetry />,
    );
    expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    expect(container.querySelector('[role="timer"]')).toBeNull();
    expect(container.querySelector(".cognition-viewport")).not.toBeNull();
    expect(screen.queryByText(/still working/i)).not.toBeInTheDocument();
  });

  it("shows a safe normalized file activity without exposing its path", () => {
    const { container } = render(
      <MessageItem
        message={msg({
          status: "streaming",
          complete: false,
          thinking: {
            status: "thinking",
            activities: [
              { id: "file-1", kind: "file", label: "Writing code", status: "started" },
            ],
          },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(container.querySelector(".cognition-caption__label")?.textContent).toBe("Writing code");
    expect(container.querySelector(".cognition-viewport")?.textContent).not.toContain("src/app.js");
  });

  it("shows an explicitly unsaved draft while the next file is being written", () => {
    render(
      <MessageItem
        message={msg({
          status: "streaming",
          content: "Saved file",
          filePreview: { path: "src/two.ts", text: "export const two = 2;" },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.getByText(/draft, not saved yet/)).toBeInTheDocument();
    expect(screen.getByText("export const two = 2;")).toBeInTheDocument();
  });

  it("offers Continue when a reply ends inside a code block", async () => {
    const onQuickAction = vi.fn();
    render(
      <MessageItem
        message={msg({ content: "Here is the fix:\n\n```js\nconst a = 1;", mode: "coding" })}
        onRetry={() => {}}
        canRetry
        onQuickAction={onQuickAction}
      />,
    );
    expect(screen.getByText("This answer stopped in the middle of the code.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(onQuickAction).toHaveBeenCalledWith(expect.stringContaining("Continue exactly where it stopped"));
  });

  it("does not offer Continue for a complete code block", () => {
    render(
      <MessageItem
        message={msg({ content: "```js\nconst a = 1;\n```", mode: "coding" })}
        onRetry={() => {}}
        canRetry
        onQuickAction={() => {}}
      />,
    );
    expect(screen.queryByText("This answer stopped in the middle of the code.")).toBeNull();
  });

  it("shows a friendly error with Try again", async () => {
    const onRetry = vi.fn();
    render(
      <MessageItem
        message={msg({
          status: "error",
          error: { code: "timeout", message: "Too slow, try again.", retryable: true },
        })}
        onRetry={onRetry}
        canRetry
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Too slow, try again.");
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledWith("m1");
  });

  it("shows the answer-mode badge on a normal reply, but not on an error", () => {
    const { unmount } = render(
      <MessageItem
        message={msg({ mode: "analyze", content: "A complete answer." })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.getByText("Analyze")).toBeInTheDocument();
    unmount();

    render(
      <MessageItem
        message={msg({
          mode: "analyze",
          status: "error",
          error: { code: "timeout", message: "Too slow, try again.", retryable: true },
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.queryByText("Analyze")).toBeNull();
  });

  it("reads a finished reply aloud and offers quick follow-ups", async () => {
    const onRead = vi.fn();
    const onQuickAction = vi.fn();
    render(
      <MessageItem
        message={msg({ content: "A short answer." })}
        onRetry={() => {}}
        canRetry
        onRead={onRead}
        onQuickAction={onQuickAction}
      />,
    );
    // Reply actions stay hidden until the message itself is clicked.
    await userEvent.click(await screen.findByText("A short answer."));
    await userEvent.click(screen.getByRole("button", { name: "Read this reply aloud" }));
    expect(onRead).toHaveBeenCalledWith("m1", "A short answer.");
    await userEvent.click(screen.getByRole("button", { name: "Explain this more simply" }));
    expect(onQuickAction).toHaveBeenCalledWith(expect.stringContaining("more simply"));
  });

  it("renders saved assistant pictures with open and download actions", () => {
    render(
      <MessageItem
        message={msg({
          content: "I created an image for you.",
          attachments: [
            {
              kind: "image",
              name: "boat.webp",
              size: 0,
              language: "",
              imageId: "cm00000000000000000000000",
              url: "/api/images/cm00000000000000000000000",
              width: 1024,
              height: 768,
            },
          ],
        })}
        onRetry={() => {}}
        canRetry
      />,
    );
    expect(screen.getByRole("img", { name: "boat.webp" })).toHaveAttribute(
      "src",
      "/api/images/cm00000000000000000000000",
    );
    expect(screen.getByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      "/api/images/cm00000000000000000000000",
    );
  });

  it("renders user text as plain text (no HTML)", () => {
    const { container } = render(
      <MessageItem message={msg({ role: "user", content: "<b>bold?</b>" })} onRetry={() => {}} canRetry />,
    );
    expect(container.querySelector("b")).toBeNull();
    expect(screen.getByText("<b>bold?</b>")).toBeInTheDocument();
  });
});

describe("<Composer />", () => {
  const setup = (props: Partial<React.ComponentProps<typeof Composer>> = {}) => {
    const onSend = vi.fn().mockResolvedValue(true);
    render(
      <Composer
        onSend={onSend}
        onStop={() => {}}
        streaming={false}
        notify={() => {}}
        focusSignal={0}
        images={[]}
        setImages={() => {}}
        onOpenStudio={() => {}}
        mode="thinking"
        onModeChange={() => {}}
        {...props}
      />,
    );
    return { onSend, input: screen.getByLabelText("Message Proxima") as HTMLTextAreaElement };
  };

  it("offers a project zip in the attach menu only in agent mode", async () => {
    setup({ agentMode: true });
    await userEvent.click(screen.getByRole("button", { name: "Add a picture or file" }));
    expect(screen.getByText("Project .zip")).toBeInTheDocument();
  });

  it("publishes speech controls for the header instead of rendering a mic in the composer", async () => {
    const onVoiceInputChange = vi.fn();
    setup({ onVoiceInputChange });

    await waitFor(() =>
      expect(onVoiceInputChange).toHaveBeenCalledWith(
        expect.objectContaining({ listening: false, supported: false, toggle: expect.any(Function) }),
      ),
    );
    expect(screen.queryByRole("button", { name: "Voice input" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Message actions" })).not.toHaveTextContent("Skills");
  });

  it("Enter sends, Shift+Enter adds a new line", async () => {
    const { onSend, input } = setup();
    await userEvent.type(input, "Line one{Shift>}{Enter}{/Shift}Line two");
    expect(onSend).not.toHaveBeenCalled();
    expect(input.value).toBe("Line one\nLine two");
    await userEvent.keyboard("{Enter}");
    expect(onSend).toHaveBeenCalledWith("Line one\nLine two", [], [], null);
    expect(input.value).toBe("");
  });

  it("can't send empty messages", async () => {
    const { onSend } = setup();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();
    await userEvent.keyboard("{Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });

  it("does not show a message character count", () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: "a".repeat(200) } });
    expect(screen.queryByText(/200\/4000/)).not.toBeInTheDocument();
  });

  it("keeps the send button fixed while mobile message actions can wrap", () => {
    setup();
    const actions = screen.getByRole("group", { name: "Message actions" });
    const send = screen.getByRole("button", { name: "Send message" });

    expect(actions.firstElementChild).toHaveClass("flex-wrap");
    expect(send.parentElement).toHaveClass("shrink-0");
  });

  it("shows Stop while a reply is streaming", async () => {
    const onStop = vi.fn();
    setup({ streaming: true, onStop });
    await userEvent.click(screen.getByRole("button", { name: "Stop generating" }));
    expect(onStop).toHaveBeenCalled();
  });

  it("restores your text if sending couldn't start", async () => {
    const onSend = vi.fn().mockResolvedValue(false);
    const { input } = setup({ onSend });
    await userEvent.type(input, "keep me{Enter}");
    await act(async () => {});
    expect(input.value).toBe("keep me");
  });

  it("shows voice mode and stops a reply that is reading", async () => {
    const onStopSpeaking = vi.fn();
    setup({
      voice: {
        enabled: true,
        handsFree: false,
        speaking: true,
        listenSignal: 0,
        onStopSpeaking,
      },
    });
    expect(screen.getByText("Speaking")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop reading" }));
    expect(onStopSpeaking).toHaveBeenCalled();
  });

  it("attaches a text file and sends its contents", async () => {
    const { onSend, input } = setup();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(fileInput, new File(["print('hi')"], "app.py", { type: "text/x-python" }));
    expect(await screen.findByText("app.py")).toBeInTheDocument();
    await userEvent.type(input, "Review{Enter}");
    expect(onSend).toHaveBeenCalledWith("Review", [{ name: "app.py", content: "print('hi')" }], [], null);
  });

  it("uses short aesthetic attachment labels and starts chat image mode", async () => {
    const onCreateImage = vi.fn();
    setup({ onCreateImage });
    await userEvent.click(screen.getByRole("button", { name: "Add a picture or file" }));
    expect(screen.getByText("Photo")).toBeInTheDocument();
    expect(screen.queryByText("Project .zip")).not.toBeInTheDocument();
    expect(screen.getByText("Files")).toBeInTheDocument();
    expect(screen.getByText("Create in chat")).toBeInTheDocument();
    expect(screen.queryByText(/Attach a picture \(up to/)).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Create or edit a picture with AI in chat" }),
    );
    expect(onCreateImage).toHaveBeenCalled();
  });

  it("pops reactive memes on typing-box slang and reacts to companion updates", async () => {
    const { input } = setup();
    expect(screen.getByRole("button", { name: "Poke Ledge companion" })).toBeInTheDocument();

    await userEvent.type(input, "bruh");
    expect(await screen.findByAltText("Glowing red-eye skull meme")).toBeInTheDocument();

    await userEvent.type(input, " it crashed");
    expect(await screen.findByAltText("Wasted meme overlay")).toBeInTheDocument();
  });
});
