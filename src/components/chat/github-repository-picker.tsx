"use client";

import { GithubLogo, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { api } from "@/lib/chat/client/api";
import type { GithubConnectorStatus, GithubRepository } from "@/lib/connectors/types";
import { cn } from "@/lib/cn";

/** Browser-safe repository metadata only; credentials never enter this component. */
export function GithubRepositoryPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: GithubRepository | null;
  onChange: (repository: GithubRepository | null) => void;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<GithubConnectorStatus | null>(null);
  const [repositories, setRepositories] = useState<GithubRepository[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { connector } = await api.githubConnector();
        if (cancelled) return;
        setStatus(connector);
        if (!connector.connected) {
          setRepositories([]);
          return;
        }
        const { repositories: items } = await api.listGithubRepositories();
        if (!cancelled) setRepositories(items);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load GitHub repositories.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedName = value?.fullName ?? "";
  const selectedIsListed = repositories.some((repository) => repository.fullName === selectedName);

  return (
    <div className="mx-auto flex w-full max-w-[46rem] flex-wrap items-center gap-2 px-4 pb-2 sm:px-6" aria-label="GitHub repository selection">
      <GithubLogo weight="fill" className="size-4 shrink-0 text-subtle" aria-hidden />
      <label htmlFor="github-repository" className="text-xs font-semibold text-subtle">
        Repository
      </label>
      <select
        id="github-repository"
        value={selectedName}
        disabled={disabled || loading || !status?.connected}
        onChange={(event) => {
          const fullName = event.target.value;
          onChange(repositories.find((repository) => repository.fullName === fullName) ?? null);
        }}
        className="min-w-0 max-w-full flex-1 rounded-lg border border-line bg-surface-solid px-2 py-1.5 text-xs font-semibold text-fg outline-none focus:border-[var(--accent)] disabled:opacity-50 sm:max-w-xs"
      >
        <option value="">{loading ? "Loading repositories…" : status?.connected ? "No repository" : "Connect GitHub"}</option>
        {value && !selectedIsListed && <option value={selectedName}>{selectedName}</option>}
        {repositories.map((repository) => (
          <option key={repository.id} value={repository.fullName}>
            {repository.fullName}{repository.private ? " · private" : ""}
          </option>
        ))}
      </select>
      {value && (
        <button
          type="button"
          aria-label="Clear selected GitHub repository"
          title="Clear selected repository"
          disabled={disabled}
          onClick={() => onChange(null)}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-subtle hover:bg-surface-hover hover:text-fg disabled:opacity-40"
        >
          <X weight="bold" className="size-3.5" aria-hidden />
        </button>
      )}
      {status && !status.connected && !loading && (
        <a href="/settings" className={cn("text-xs font-semibold text-[var(--accent-text)] hover:underline")}>
          Connect GitHub
        </a>
      )}
      {error && <span role="alert" className="w-full text-xs text-red-500">{error}</span>}
    </div>
  );
}
