"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  ArrowClockwise,
  ArrowLeft,
  Check,
  Code,
  Columns,
  Copy,
  Desktop,
  DeviceMobile,
  DeviceTablet,
  DownloadSimple,
  Eye,
  FileCode,
  FolderOpen,
  Play,
  Plus,
  SidebarSimple,
  TerminalWindow,
  Trash,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  buildSandboxDocument,
  sanitizeFilePath,
  STARTER_SANDBOX_FILES,
  type GeneratedFile,
} from "@/lib/chat/client/code-bundle";
import { cn } from "@/lib/cn";
import {
  executeRealShellCommand,
  RealShellError,
} from "@/lib/sandbox/real-shell";
import { loadSandboxProject, saveSandboxProject } from "@/lib/sandbox/storage";
import { site } from "@/lib/site";

type DesktopLayout = "split" | "preview" | "code";
type MobileTab = "preview" | "code" | "terminal" | "files";
type ViewportMode = "full" | "tablet" | "mobile";
type BottomTab = "terminal" | "console";

type ConsoleEntry = {
  id: number;
  level: "log" | "info" | "warn" | "error";
  text: string;
  time: string;
};

type TerminalEntry = {
  id: number;
  kind: "cmd" | "stdout" | "stderr" | "exit" | "system";
  prompt?: string;
  text: string;
  /** Real exit code from the execution engine (shown after each command). */
  exitCode?: number;
  /** Real wall-clock duration of the execution, in milliseconds. */
  durationMs?: number;
};

/** Shell-style prompt path: `/workspace/src` → `~/src` (like a real bash prompt). */
function shellCwd(cwd: string): string {
  if (cwd === "/workspace") return "~";
  if (cwd.startsWith("/workspace/")) return `~${cwd.slice("/workspace".length)}`;
  return cwd || "/workspace";
}

/**
 * Renders a stored prompt (`proxima@sandbox:~/src$`) in the terminal's calm
 * three-tone style: sage user@host, slate path, dim glyph — same as the
 * live prompt bar below.
 */
function ShellPromptLabel({ prompt }: { prompt: string }) {
  const match = prompt.match(/^([^:]+)(:.*)?([$#])$/);
  if (!match) {
    return <span className="font-semibold text-[var(--term-user)]">{prompt}</span>;
  }
  const [, userHost, path, glyph] = match;
  return (
    <span className="shrink-0">
      <span className="font-semibold text-[var(--term-user)]">{userHost}</span>
      {path && <span className="text-[var(--term-path)]">{path}</span>}
      <span className="text-[var(--term-dim)]">{glyph}</span>
    </span>
  );
}

function inferLanguage(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "txt";
  const map: Record<string, string> = {
    html: "html",
    htm: "html",
    css: "css",
    js: "js",
    mjs: "js",
    jsx: "jsx",
    ts: "ts",
    tsx: "tsx",
    json: "json",
    svg: "svg",
    md: "md",
    py: "python",
  };
  return map[ext] ?? ext;
}

export function SandboxWorkspace() {
  const initialProject = useMemo(() => loadSandboxProject(), []);
  const [projectName] = useState(initialProject.projectName);
  const [files, setFiles] = useState<GeneratedFile[]>(initialProject.files);
  const [activePath, setActivePath] = useState<string>(
    initialProject.files[0]?.path ?? STARTER_SANDBOX_FILES[0]!.path,
  );

  // Desktop & mobile layout states
  const [desktopLayout, setDesktopLayout] = useState<DesktopLayout>("split");
  const [mobileTab, setMobileTab] = useState<MobileTab>("preview");
  const [viewport, setViewport] = useState<ViewportMode>("full");
  const [showFilesSidebar, setShowFilesSidebar] = useState(true);
  const [desktopDrawerOpen, setDesktopDrawerOpen] = useState(true);
  const [drawerHeight, setDrawerHeight] = useState(224); // px; user-resizable on desktop
  const [bottomTab, setBottomTab] = useState<BottomTab>("terminal");

  // File creation state (no browser window.prompt popups!)
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [newFileError, setNewFileError] = useState<string | null>(null);

  // Preview compile & run state
  const [compiledFiles, setCompiledFiles] = useState<GeneratedFile[]>(initialProject.files);
  const [runCounter, setRunCounter] = useState(1);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [copied, setCopied] = useState(false);
  const [terminalCopied, setTerminalCopied] = useState(false);
  const [zipping, setZipping] = useState(false);

  // Terminal state. The editor preview stays local; the terminal is a real,
  // authenticated Linux shell and never falls back to browser simulation.
  const [shellCwdPath, setShellCwdPath] = useState("/workspace");
  const [cmdInput, setCmdInput] = useState("");
  const [cmdRunning, setCmdRunning] = useState(false);
  const [terminalHistory, setTerminalHistory] = useState<string[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number>(-1);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([
    {
      id: 1,
      kind: "system",
      text: "Proxima real Linux shell — persistent /workspace. Commands use actual stdout, stderr, and exit status; no browser simulation is used.",
    },
  ]);

  const syncedFilesRef = useRef<Map<string, string>>(new Map());
  const cmdRunningRef = useRef(false);
  const entrySeq = useRef(2);
  const logSeq = useRef(1);
  const runCounterRef = useRef(1);
  const terminalScrollRef = useRef<HTMLDivElement>(null);
  const cmdInputRef = useRef<HTMLInputElement>(null);

  // Persist edits back to storage
  useEffect(() => {
    saveSandboxProject({ projectName, files });
  }, [files, projectName]);

  // Debounced live preview compile — updates srcDoc smoothly without jarring iframe remounts
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setCompiledFiles(files);
    }, 380);
    return () => window.clearTimeout(timer);
  }, [files]);

  const runId = `sandbox-run-${runCounter}`;

  // Stream iframe console.* & runtime errors cleanly
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        __proximaSandbox?: boolean;
        runId?: string;
        level?: ConsoleEntry["level"];
        text?: string;
      } | null;
      if (!data || !data.__proximaSandbox || data.runId !== runId) return;
      const now = new Date();
      const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
      setConsoleLogs((prev) => [
        ...prev.slice(-150),
        {
          id: logSeq.current++,
          level: data.level ?? "log",
          text: String(data.text ?? ""),
          time,
        },
      ]);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [runId]);

  // Keep terminal scrolled to latest output
  useEffect(() => {
    const el = terminalScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [terminalEntries, consoleLogs, bottomTab, mobileTab, desktopDrawerOpen]);

  const visibleFiles = useMemo(() => files.filter((f) => !f.path.endsWith(".gitkeep")), [files]);

  const activeFile = useMemo(
    () => visibleFiles.find((f) => f.path === activePath) ?? visibleFiles[0] ?? null,
    [visibleFiles, activePath],
  );

  const srcDoc = useMemo(() => buildSandboxDocument(compiledFiles, runId), [compiledFiles, runId]);

  const errorCount = useMemo(
    () => consoleLogs.filter((l) => l.level === "error").length,
    [consoleLogs],
  );

  const compiling = files !== compiledFiles;

  const triggerManualRun = useCallback(() => {
    const nextRun = runCounterRef.current + 1;
    runCounterRef.current = nextRun;
    setConsoleLogs([]);
    setCompiledFiles(files);
    setRunCounter(nextRun);
  }, [files]);

  const handleDownloadZip = useCallback(async () => {
    if (zipping) return;
    setZipping(true);
    try {
      const { downloadFilesAsZip } = await import("@/lib/chat/client/zip");
      const safeSlug = projectName.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/^-|-$/g, "") || "proxima-project";
      downloadFilesAsZip(
        visibleFiles.map((f) => ({ path: f.path, content: f.content })),
        `${safeSlug}.zip`,
      );
    } finally {
      setZipping(false);
    }
  }, [visibleFiles, projectName, zipping]);

  const updateActiveContent = useCallback(
    (nextContent: string) => {
      if (!activeFile) return;
      setFiles((prev) =>
        prev.map((f) => (f.path === activeFile.path ? { ...f, content: nextContent } : f)),
      );
    },
    [activeFile],
  );

  const handleCreateFile = useCallback(
    (e?: React.FormEvent) => {
      e?.preventDefault();
      const safe = sanitizeFilePath(newFileName.trim());
      if (!safe) {
        setNewFileError("Enter a valid path like src/utils.js");
        return;
      }
      if (files.some((f) => f.path === safe)) {
        setActivePath(safe);
        setAddingFile(false);
        setNewFileName("");
        setNewFileError(null);
        return;
      }
      const next: GeneratedFile = { path: safe, language: inferLanguage(safe), content: "" };
      setFiles((prev) => [...prev, next]);
      setActivePath(safe);
      setAddingFile(false);
      setNewFileName("");
      setNewFileError(null);
    },
    [files, newFileName],
  );

  const handleDeleteFile = useCallback(
    (path: string) => {
      if (visibleFiles.length <= 1) return;
      setFiles((prev) => {
        const remaining = prev.filter((f) => f.path !== path);
        if (activePath === path) {
          const nextVisible = remaining.find((f) => !f.path.endsWith(".gitkeep"));
          setActivePath(nextVisible?.path ?? "");
        }
        return remaining;
      });
    },
    [activePath, visibleFiles.length],
  );

  const copyActiveCode = useCallback(async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* ignore */
    }
  }, [activeFile]);

  const runTerminalCommand = useCallback(
    async (rawCommand: string) => {
      const command = rawCommand.trim();
      if (!command || cmdRunningRef.current) return;

      const promptLabel = `proxima@sandbox:${shellCwd(shellCwdPath)}$`;
      cmdRunningRef.current = true;
      setCmdInput("");
      setHistoryCursor(-1);
      setCmdRunning(true);
      setTerminalHistory((prev) => [...prev, command].slice(-100));

      setTerminalEntries((prev) => [
        ...prev.slice(-240),
        { id: entrySeq.current++, kind: "cmd", prompt: promptLabel, text: command },
      ]);

      try {
        const executed = await executeRealShellCommand({
          command,
          cwd: shellCwdPath,
          files: files.map(({ path, content }) => ({ path, content })),
          syncedFiles: syncedFilesRef.current,
          approveDelete: (paths) =>
            window.confirm(`Delete ${paths.length === 1 ? paths[0] : `${paths.length} files`} from the Linux workspace? This cannot be undone.`),
          approveCommand: (command) =>
            window.confirm(`Approve this external or destructive Linux command?\n\n${command}`),
        });
        syncedFilesRef.current = executed.syncedFiles;
        const result = executed.result;
        setShellCwdPath(result.cwd);

        const added: TerminalEntry[] = [];
        if (result.stdout) {
          added.push({ id: entrySeq.current++, kind: "stdout", text: result.stdout });
        }
        if (result.stderr) {
          added.push({ id: entrySeq.current++, kind: "stderr", text: result.stderr });
        }
        added.push({
          id: entrySeq.current++,
          kind: "exit",
          text: `exit ${result.exitCode} · ${result.durationMs}ms${result.timedOut ? " · timed out" : ""}${result.truncated ? " · output truncated" : ""}`,
          exitCode: result.exitCode,
          durationMs: result.durationMs,
        });
        setTerminalEntries((prev) => [...prev.slice(-240), ...added]);
      } catch (error) {
        const message =
          error instanceof RealShellError
            ? error.message
            : "The real Linux shell could not complete that command. No simulated output was used.";
        setTerminalEntries((prev) => [
          ...prev.slice(-240),
          { id: entrySeq.current++, kind: "stderr", text: message },
        ]);
      } finally {
        cmdRunningRef.current = false;
        setCmdRunning(false);
        window.requestAnimationFrame(() => cmdInputRef.current?.focus());
      }
    },
    [files, shellCwdPath],
  );

  const handleTerminalKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void runTerminalCommand(cmdInput);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (terminalHistory.length === 0) return;
      const nextIdx = historyCursor < 0 ? terminalHistory.length - 1 : Math.max(0, historyCursor - 1);
      setHistoryCursor(nextIdx);
      setCmdInput(terminalHistory[nextIdx] ?? "");
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (historyCursor < 0) return;
      const nextIdx = historyCursor + 1;
      if (nextIdx >= terminalHistory.length) {
        setHistoryCursor(-1);
        setCmdInput("");
      } else {
        setHistoryCursor(nextIdx);
        setCmdInput(terminalHistory[nextIdx] ?? "");
      }
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const parts = cmdInput.split(/\s+/);
      const last = parts[parts.length - 1] ?? "";
      if (!last) return;
      const match = visibleFiles.find((f) => f.path.toLowerCase().startsWith(last.toLowerCase()));
      if (match) {
        parts[parts.length - 1] = match.path;
        setCmdInput(parts.join(" "));
      }
    }
  };

  // Shared File Explorer panel (used in Desktop Sidebar & Mobile Files Tab)
  const renderFileExplorer = (mobileMode: boolean) => (
    <div className="flex h-full min-h-0 flex-col bg-surface-solid/95">
      <div className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-widest text-subtle uppercase">
          <FolderOpen weight="bold" className="size-3.5" aria-hidden />
          Files ({visibleFiles.length})
        </span>
        <button
          type="button"
          onClick={() => {
            setAddingFile((v) => !v);
            setNewFileError(null);
          }}
          aria-label="New file"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2 text-xs font-bold text-fg transition-colors hover:bg-surface-hover"
        >
          <Plus weight="bold" className="size-3.5" aria-hidden />
          <span>New</span>
        </button>
      </div>

      {addingFile && (
        <form onSubmit={handleCreateFile} className="shrink-0 border-b border-line bg-surface-hover/50 p-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => {
                setNewFileName(e.target.value);
                setNewFileError(null);
              }}
              placeholder="e.g. src/app.js"
              autoFocus
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-bg px-2.5 font-mono text-xs text-fg outline-none focus:border-accent"
            />
            <button
              type="submit"
              className="h-9 shrink-0 rounded-lg bg-inverse px-2.5 text-xs font-semibold text-on-inverse"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingFile(false);
                setNewFileError(null);
              }}
              aria-label="Cancel new file"
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-line text-muted hover:text-fg"
            >
              <X weight="bold" className="size-3.5" aria-hidden />
            </button>
          </div>
          {newFileError && <p className="mt-1.5 text-[11px] font-semibold text-danger">{newFileError}</p>}
        </form>
      )}

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
        {visibleFiles.map((file) => {
          const active = file.path === activeFile?.path;
          return (
            <div
              key={file.path}
              className={cn(
                "group flex items-center justify-between gap-1 rounded-xl px-2.5 transition-colors",
                mobileMode ? "min-h-11" : "py-1.5",
                active ? "bg-surface-hover text-fg ring-1 ring-line" : "text-muted hover:bg-surface-hover/60 hover:text-fg",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setActivePath(file.path);
                  if (mobileMode) setMobileTab("code");
                }}
                className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
              >
                <FileCode weight={active ? "fill" : "regular"} className="size-4 shrink-0 text-[var(--accent-text)]" aria-hidden />
                <span className="truncate font-mono text-xs font-semibold">{file.path}</span>
              </button>
              {visibleFiles.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDeleteFile(file.path)}
                  aria-label={`Delete ${file.path}`}
                  className={cn(
                    "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-subtle transition hover:bg-danger/15 hover:text-danger",
                    mobileMode ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus:opacity-100",
                  )}
                >
                  <Trash weight="bold" className="size-3.5" aria-hidden />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  // Shared Code Editor panel
  const renderCodeEditor = (mobileMode: boolean) => (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-bg">
      {/* File pills strip (always handy on mobile, also quick switcher on desktop) */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface-solid/80 px-2.5 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
          {visibleFiles.map((file) => {
            const selected = file.path === activeFile?.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setActivePath(file.path)}
                className={cn(
                  "shrink-0 rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors",
                  selected ? "bg-surface-hover text-fg ring-1 ring-line" : "text-subtle hover:text-fg",
                )}
              >
                {file.path}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => void copyActiveCode()}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-line px-2.5 text-[11px] font-bold text-muted transition-colors hover:bg-surface-hover hover:text-fg"
        >
          {copied ? <Check weight="bold" className="size-3.5 text-[var(--term-green)]" /> : <Copy weight="bold" className="size-3.5" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>

      <textarea
        value={activeFile?.content ?? ""}
        onChange={(e) => updateActiveContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const val = el.value;
            updateActiveContent(`${val.slice(0, start)}  ${val.slice(end)}`);
            window.requestAnimationFrame(() => {
              el.selectionStart = el.selectionEnd = start + 2;
            });
          }
        }}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label={activeFile ? `Edit ${activeFile.path}` : "Code editor"}
        className={cn(
          "min-h-0 w-full flex-1 resize-none bg-transparent p-3.5 font-mono leading-relaxed text-fg outline-none selection:bg-accent/25",
          mobileMode ? "text-[13px]" : "text-[13px] sm:p-4",
        )}
      />
    </div>
  );

  // Shared Preview panel — full-bleed edge-to-edge by default, zero tiny box glitches!
  const renderPreview = (mobileMode: boolean) => {
    const isFramed = !mobileMode && viewport !== "full";
    const frameWidth = viewport === "mobile" ? "w-[390px]" : "w-[768px]";

    return (
      <div
        className={cn(
          "relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden",
          isFramed ? "items-center justify-center bg-surface-hover/50 p-4" : "bg-white",
        )}
      >
        <div
          className={cn(
            "relative flex min-h-0 flex-col overflow-hidden bg-white transition-[width] duration-200",
            isFramed
              ? cn(frameWidth, "h-full max-w-full rounded-2xl border border-line shadow-2xl")
              : "h-full w-full",
          )}
        >
          <iframe
            key={runCounter}
            title={`${site.shortName} Live Sandbox Preview`}
            sandbox="allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock"
            srcDoc={srcDoc}
            className="block h-full w-full flex-1 border-0 bg-[var(--term-bg)]"
          />
        </div>
      </div>
    );
  };

  // Plain-text dump of the terminal buffer (for the Copy button).
  const copyTerminal = useCallback(async () => {
    try {
      const text = terminalEntries
        .map((e) => (e.kind === "cmd" ? `${e.prompt ?? "$"} ${e.text}` : e.text))
        .join("\n");
      await navigator.clipboard.writeText(text);
      setTerminalCopied(true);
      window.setTimeout(() => setTerminalCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  }, [terminalEntries]);

  // Desktop drawer resize: drag the top edge, clamped between 140px and 60vh.
  const startDrawerResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const startH = drawerHeight;
      const onMove = (ev: PointerEvent) => {
        const next = Math.min(Math.max(140, startH + (startY - ev.clientY)), window.innerHeight * 0.6);
        setDrawerHeight(Math.round(next));
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [drawerHeight],
  );

  // Shared Terminal + Console panel
  const renderTerminalAndConsole = (mobileMode: boolean) => (
    <div className="flex h-full min-h-0 min-w-0 flex-col bg-[var(--term-bg)] text-[var(--term-ink)]">
      {/* Toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[var(--term-head)] px-3 py-1.5">
        <div className="flex items-center gap-1" role="tablist" aria-label="Output views">
          <button
            type="button"
            role="tab"
            aria-selected={bottomTab === "terminal"}
            onClick={() => setBottomTab("terminal")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
              bottomTab === "terminal" ? "bg-white/10 text-white" : "text-[var(--term-dim)] hover:text-[var(--term-ink)]",
            )}
          >
            <TerminalWindow weight="bold" className="size-3.5" aria-hidden />
            <span>Terminal</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bottomTab === "console"}
            onClick={() => setBottomTab("console")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition-colors",
              bottomTab === "console" ? "bg-white/10 text-white" : "text-[var(--term-dim)] hover:text-[var(--term-ink)]",
            )}
          >
            <span>Console</span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5 text-[10px] font-bold",
                errorCount > 0 ? "bg-[var(--term-red)]/20 text-[var(--term-red)]" : "bg-white/10 text-[var(--term-dim)]",
              )}
            >
              {consoleLogs.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "hidden items-center gap-1.5 rounded px-1.5 py-1 text-[10px] font-semibold sm:inline-flex",
              cmdRunning ? "text-[var(--term-amber)]" : "text-[var(--term-faint)]",
            )}
            title={cmdRunning ? "Command running" : "Session idle"}
          >
            <span
              className={cn("size-1.5 rounded-full", cmdRunning ? "bg-[var(--term-amber)]" : "bg-[var(--term-green)]")}
              aria-hidden
            />
            {cmdRunning ? "running" : "idle"}
          </span>
          {bottomTab === "terminal" && (
            <button
              type="button"
              onClick={() => void copyTerminal()}
              className="rounded-md px-2 py-1 text-[11px] font-bold text-[var(--term-dim)] transition-colors hover:bg-white/10 hover:text-[var(--term-ink)]"
            >
              {terminalCopied ? "Copied" : "Copy"}
            </button>
          )}
          <button
            type="button"
            onClick={() => (bottomTab === "terminal" ? setTerminalEntries([]) : setConsoleLogs([]))}
            className="rounded-md px-2 py-1 text-[11px] font-bold text-[var(--term-dim)] transition-colors hover:bg-white/10 hover:text-[var(--term-ink)]"
          >
            Clear
          </button>
          {!mobileMode && (
            <button
              type="button"
              onClick={() => setDesktopDrawerOpen(false)}
              aria-label="Hide terminal"
              className="inline-flex size-7 items-center justify-center rounded-md text-[var(--term-dim)] hover:bg-white/10 hover:text-[var(--term-ink)]"
            >
              <X weight="bold" className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      {bottomTab === "terminal" ? (
        <>
          {/* Scrollable output */}
          <div
            ref={terminalScrollRef}
            onClick={() => cmdInputRef.current?.focus()}
            className="min-h-0 flex-1 cursor-text space-y-1 overflow-y-auto px-3.5 py-2.5 font-mono text-xs leading-[1.6]"
          >
            {terminalEntries.length === 0 && (
              <p className="text-[var(--term-faint)]">Buffer cleared. Type a command to start again.</p>
            )}
            {terminalEntries.map((entry) => {
              if (entry.kind === "cmd") {
                return (
                  <div key={entry.id} className="flex flex-wrap gap-x-2 break-all">
                    <ShellPromptLabel prompt={entry.prompt ?? "$"} />
                    <span className="text-[var(--term-ink)]">{entry.text}</span>
                  </div>
                );
              }
              if (entry.kind === "stderr") {
                return (
                  <pre key={entry.id} className="whitespace-pre-wrap break-words text-[var(--term-red)]">
                    {entry.text}
                  </pre>
                );
              }
              if (entry.kind === "exit") {
                const failed = (entry.exitCode ?? 0) !== 0;
                return (
                  <p
                    key={entry.id}
                    className={cn(
                      "flex items-center gap-2 text-[11px]",
                      failed ? "font-semibold text-[var(--term-red)]" : "text-[var(--term-faint)]",
                    )}
                  >
                    <span>{entry.text}</span>
                    {failed && <span aria-hidden>✗</span>}
                  </p>
                );
              }
              if (entry.kind === "system") {
                return (
                  <p key={entry.id} className="text-[var(--term-faint)]">
                    {entry.text}
                  </p>
                );
              }
              return (
                <pre key={entry.id} className="whitespace-pre-wrap break-words text-[var(--term-dim)]">
                  {entry.text}
                </pre>
              );
            })}
            {cmdRunning && <p className="text-[var(--term-faint)]">…</p>}
          </div>

          {/* Interactive prompt */}
          <div className="flex shrink-0 items-center gap-2 border-t border-white/10 bg-[var(--term-bar)] px-3.5 py-2 font-mono text-xs">
            <span className="shrink-0 whitespace-nowrap">
              <span className="font-semibold text-[var(--term-user)]">proxima@sandbox</span>
              <span className="text-[var(--term-path)]">:{shellCwd(shellCwdPath)}</span>
              <span className="text-[var(--term-dim)]">$</span>
            </span>
            <span className="relative flex min-w-0 flex-1 items-center">
              <input
                ref={cmdInputRef}
                type="text"
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                onKeyDown={handleTerminalKeyDown}
                disabled={cmdRunning}
                aria-label={`${site.shortName} terminal input`}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className={cn(
                  "min-w-0 flex-1 bg-transparent text-[var(--term-ink)] outline-none",
                  cmdInput === "" && "caret-transparent",
                )}
              />
              {cmdInput === "" && !cmdRunning && (
                <span aria-hidden className="term-cursor pointer-events-none absolute left-0" />
              )}
            </span>
            <button
              type="button"
              onClick={() => void runTerminalCommand(cmdInput)}
              disabled={cmdRunning || !cmdInput.trim()}
              aria-label="Run command"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-white/10 text-[var(--term-ink)] transition hover:bg-white/20 disabled:opacity-40"
            >
              <Play weight="bold" className="size-3.5" aria-hidden />
            </button>
          </div>
        </>
      ) : (
        <div
          ref={terminalScrollRef}
          className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3.5 py-2.5 font-mono text-xs"
        >
          {consoleLogs.length === 0 ? (
            <p className="text-[var(--term-faint)]">
              {compiling
                ? "Compiling preview…"
                : "No console output yet. Logs and errors from the live preview appear here."}
            </p>
          ) : (
            <>
              <p className="mb-2 text-[11px] text-[var(--term-faint)]">
                preview run #{runCounter} · {visibleFiles.length} file{visibleFiles.length === 1 ? "" : "s"}
                {errorCount > 0 ? ` · ${errorCount} error${errorCount === 1 ? "" : "s"}` : " · no errors"}
              </p>
              {consoleLogs.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-start gap-2.5 rounded px-2 py-1",
                    entry.level === "error"
                      ? "bg-[var(--term-red)]/15 text-[var(--term-red)]"
                      : entry.level === "warn"
                        ? "bg-[var(--term-amber)]/15 text-[var(--term-amber)]"
                        : "text-[var(--term-dim)]",
                  )}
                >
                  <span className="shrink-0 text-[10px] text-[var(--term-faint)]">{entry.time}</span>
                  <span className="min-w-0 whitespace-pre-wrap break-words">{entry.text}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-bg text-fg pt-safe">
      {/* TOP BAR */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-line bg-surface-solid/95 px-2.5 sm:px-4">
        {/* Left: Back + Project Name + Desktop Sidebar Toggle */}
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/app"
            aria-label={`Back to ${site.shortName} Chat`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-hover"
          >
            <ArrowLeft weight="bold" className="size-4" aria-hidden />
            <span className="hidden sm:inline">Chat</span>
          </Link>

          <button
            type="button"
            onClick={() => setShowFilesSidebar((v) => !v)}
            aria-label="Toggle file explorer"
            title="Toggle file explorer"
            className={cn(
              "hidden h-9 w-9 items-center justify-center rounded-xl border border-line transition-colors lg:inline-flex",
              showFilesSidebar ? "bg-surface-hover text-fg" : "text-muted hover:text-fg",
            )}
          >
            <SidebarSimple weight="bold" className="size-4" aria-hidden />
          </button>

          <div className="min-w-0 pl-0.5">
            <p className="truncate text-xs font-semibold tracking-tight text-fg sm:text-sm">
              {projectName}
            </p>
            <p className="hidden text-[11px] font-medium text-subtle sm:block">
              {site.shortName} Sandbox · {visibleFiles.length} {visibleFiles.length === 1 ? "file" : "files"}
            </p>
          </div>
        </div>

        {/* Center: Desktop Layout Mode Switcher */}
        <div className="hidden items-center gap-1 rounded-xl border border-line bg-bg p-1 lg:flex">
          {(
            [
              { id: "split", label: "Split", Icon: Columns },
              { id: "preview", label: "Preview", Icon: Eye },
              { id: "code", label: "Code", Icon: Code },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setDesktopLayout(id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
                desktopLayout === id ? "bg-inverse text-on-inverse" : "text-muted hover:text-fg",
              )}
            >
              <Icon weight="bold" className="size-3.5" aria-hidden />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Right: Viewport Frame (Desktop), Terminal Toggle (Desktop), Run, Download .zip */}
        <div className="flex shrink-0 items-center gap-1.5">
          {desktopLayout !== "code" && (
            <div className="hidden items-center gap-0.5 rounded-xl border border-line bg-bg p-1 xl:flex">
              {(
                [
                  { id: "full", label: "Full width", Icon: Desktop },
                  { id: "tablet", label: "Tablet frame", Icon: DeviceTablet },
                  { id: "mobile", label: "Mobile frame", Icon: DeviceMobile },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setViewport(id)}
                  aria-label={label}
                  title={label}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-lg transition-colors",
                    viewport === id ? "bg-surface-hover text-fg" : "text-subtle hover:text-fg",
                  )}
                >
                  <Icon weight="bold" className="size-3.5" aria-hidden />
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setDesktopDrawerOpen((v) => !v)}
            className={cn(
              "hidden h-9 items-center gap-1.5 rounded-xl border border-line px-2.5 text-xs font-semibold transition-colors lg:inline-flex",
              desktopDrawerOpen ? "bg-surface-hover text-fg" : "text-muted hover:text-fg",
            )}
          >
            <TerminalWindow weight="bold" className="size-4 text-[var(--term-green)]" aria-hidden />
            <span>Prompt</span>
            {errorCount > 0 && (
              <span className="rounded-full bg-[var(--term-red)]/15 px-1.5 text-[10px] font-bold text-[var(--term-red)]">
                {errorCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={triggerManualRun}
            aria-label="Run preview"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line px-2.5 text-xs font-semibold text-fg transition-colors hover:bg-surface-hover sm:px-3"
          >
            <ArrowClockwise weight="bold" className="size-4" aria-hidden />
            <span className="hidden sm:inline">Run</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadZip()}
            disabled={zipping}
            aria-label="Download project as zip"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-inverse px-3 text-xs font-semibold text-on-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <DownloadSimple weight="bold" className="size-4" aria-hidden />
            <span>{zipping ? "Zipping…" : ".zip"}</span>
          </button>
        </div>
      </header>

      {/* DESKTOP WORKSPACE (lg+) */}
      <div className="hidden min-h-0 flex-1 overflow-hidden lg:flex">
        {showFilesSidebar && (
          <aside className="w-56 shrink-0 overflow-hidden border-r border-line">
            {renderFileExplorer(false)}
          </aside>
        )}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex min-h-0 flex-1 overflow-hidden">
            {desktopLayout !== "preview" && (
              <section
                aria-label="Code editor"
                className={cn(
                  "flex min-h-0 min-w-0 flex-col overflow-hidden",
                  desktopLayout === "split" ? "w-[42%] shrink-0 border-r border-line" : "flex-1",
                )}
              >
                {renderCodeEditor(false)}
              </section>
            )}

            {desktopLayout !== "code" && (
              <section
                aria-label="Live preview"
                className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
              >
                {renderPreview(false)}
              </section>
            )}
          </div>

          {desktopDrawerOpen && (
            <section
              aria-label="Terminal and console"
              className="flex shrink-0 flex-col overflow-hidden border-t border-line"
              style={{ height: drawerHeight }}
            >
              <div
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize terminal"
                onPointerDown={startDrawerResize}
                className="group flex h-2 shrink-0 cursor-row-resize items-center justify-center bg-[var(--term-head)]"
              >
                <span className="h-0.5 w-10 rounded-full bg-white/20 transition-colors group-hover:bg-white/40" />
              </div>
              {renderTerminalAndConsole(false)}
            </section>
          )}
        </div>
      </div>

      {/* MOBILE / TABLET WORKSPACE (< lg): Dedicated Full-Screen Tabs — Zero Squished Panes */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:hidden">
        <div className="min-h-0 flex-1 overflow-hidden">
          {mobileTab === "preview" && renderPreview(true)}
          {mobileTab === "code" && renderCodeEditor(true)}
          {mobileTab === "terminal" && renderTerminalAndConsole(true)}
          {mobileTab === "files" && renderFileExplorer(true)}
        </div>

        <nav
          aria-label="Sandbox views"
          className="grid shrink-0 grid-cols-4 border-t border-line bg-surface-solid pb-safe"
        >
          {(
            [
              { id: "preview", label: "Preview", Icon: Play },
              { id: "code", label: "Code", Icon: Code },
              { id: "terminal", label: "Terminal", Icon: TerminalWindow },
              { id: "files", label: "Files", Icon: FolderOpen },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                className={cn(
                  "relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors",
                  active ? "text-fg" : "text-subtle",
                )}
              >
                {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-fg" aria-hidden />}
                <Icon weight={active ? "fill" : "bold"} className="size-4.5" aria-hidden />
                <span>{label}</span>
                {id === "terminal" && errorCount > 0 && (
                  <span className="absolute top-1.5 right-4 size-2 rounded-full bg-[var(--term-red)]" aria-hidden />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
