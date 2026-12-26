"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { GithubLogo, LinkSimple } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/chat/client/api";
import type { GithubConnectorStatus, GithubRepository } from "@/lib/connectors/types";

const DEFAULT_RETURN_TO = "/settings#settings-connectors";

function errorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    return String(error.code);
  }
  return "";
}

function apiErrorMessage(error: unknown): string {
  switch (errorCode(error)) {
    case "github_reconnect_required":
      return "Your GitHub connection expired or was revoked. Please reconnect GitHub.";
    case "github_not_connected":
      return "Connect GitHub before listing repositories.";
    case "github_connector_not_configured":
      return "GitHub repository access is not configured yet.";
    default:
      return "GitHub could not be loaded. Please try again.";
  }
}

export function githubConnectorErrorMessage(code: string): string {
  switch (code) {
    case "not_configured":
    case "configuration":
      return "GitHub repository access is not configured yet. Please contact the site administrator.";
    case "state":
      return "The GitHub connection session expired. Please try again.";
    case "denied":
      return "GitHub connection was cancelled.";
    case "already_connected":
      return "That GitHub account is already connected to another PROXIMA account.";
    case "reconnect":
      return "Your GitHub connection expired or was revoked. Please reconnect GitHub.";
    default:
      return "GitHub could not be connected. Please try again.";
  }
}

/** Shared Settings/chat UI for connecting, listing, reconnecting, and disconnecting GitHub. */
export function GithubConnectorPanel({
  initialStatus,
  returnTo = DEFAULT_RETURN_TO,
}: {
  /** Settings supplies the server-loaded status to avoid a loading flash. */
  initialStatus?: GithubConnectorStatus;
  returnTo?: string;
}) {
  const [status, setStatus] = useState<GithubConnectorStatus | null>(initialStatus ?? null);
  const [repositories, setRepositories] = useState<GithubRepository[]>([]);
  const [loading, setLoading] = useState(!initialStatus);
  const [repositoriesLoading, setRepositoriesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [reloadSignal, setReloadSignal] = useState(0);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("connectorError");
    if (!code) return;
    const timer = window.setTimeout(() => setError(githubConnectorErrorMessage(code)), 0);
    return () => window.clearTimeout(timer);
  }, [reloadSignal]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(!initialStatus);
      setError(null);
      try {
        const nextStatus = initialStatus ?? (await api.githubConnector()).connector;
        if (cancelled) return;
        setStatus(nextStatus);
        if (!nextStatus.connected) {
          setRepositories([]);
          setRepositoriesLoading(false);
          return;
        }

        setRepositoriesLoading(true);
        try {
          const result = await api.listGithubRepositories();
          if (!cancelled) setRepositories(result.repositories);
        } catch (loadError) {
          if (!cancelled) {
            setRepositories([]);
            setError(apiErrorMessage(loadError));
          }
        } finally {
          if (!cancelled) setRepositoriesLoading(false);
        }
      } catch (loadError) {
        if (!cancelled) {
          setStatus(initialStatus ?? { configured: true, connected: false, login: null });
          setError(apiErrorMessage(loadError));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [initialStatus, reloadSignal]);

  const connectHref = `/api/connectors/github/start?returnTo=${encodeURIComponent(returnTo)}`;

  const disconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      await api.disconnectGithubConnector();
      setStatus((current) =>
        current ? { ...current, connected: false, login: null } : current,
      );
      setRepositories([]);
    } catch (disconnectError) {
      setError(apiErrorMessage(disconnectError));
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading || !status) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted" role="status">
        <Spinner label="Checking GitHub connection" />
        Checking GitHub connection…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-sm font-semibold text-red-700 dark:text-red-300">
          {error}
        </p>
      )}

      {!status.connected ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-line bg-surface-hover">
              <GithubLogo weight="fill" className="size-5" aria-hidden />
            </span>
            <div>
              <h3 className="font-extrabold">Connect GitHub</h3>
              <p className="mt-1 text-sm text-muted">
                Connect your GitHub account to access your repositories.
              </p>
            </div>
          </div>
          {status.configured ? (
            <a href={connectHref} className={buttonClasses(undefined, "shrink-0")}>
              <GithubLogo weight="fill" className="size-4" aria-hidden />
              Connect GitHub
            </a>
          ) : (
            <p className="text-sm font-semibold text-muted">GitHub connector isn&apos;t configured yet.</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl border border-line bg-surface-hover">
                <GithubLogo weight="fill" className="size-5" aria-hidden />
              </span>
              <div>
                <p className="font-extrabold">GitHub connected</p>
                <p className="text-sm text-muted">@{status.login ?? "github-user"}</p>
              </div>
            </div>
            <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              Repository access on
            </span>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold">Your repositories</h3>
              {!repositoriesLoading && !error && (
                <button
                  type="button"
                  onClick={() => setReloadSignal((value) => value + 1)}
                  className="tap text-xs font-bold text-muted hover:text-fg"
                >
                  Refresh
                </button>
              )}
            </div>
            {repositoriesLoading ? (
              <div className="flex items-center gap-2 rounded-2xl border border-line p-4 text-sm text-muted" role="status">
                <Spinner label="Loading GitHub repositories" />
                Loading repositories…
              </div>
            ) : repositories.length > 0 ? (
              <ul className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-label="GitHub repositories">
                {repositories.map((repository) => (
                  <li key={repository.id} className="rounded-2xl border border-line bg-surface-hover/50 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={repository.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-bold text-fg underline decoration-line underline-offset-4 hover:decoration-current"
                      >
                        <LinkSimple weight="bold" className="size-4 shrink-0" aria-hidden />
                        {repository.fullName}
                      </a>
                      {repository.private && (
                        <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-bold uppercase text-muted">
                          Private
                        </span>
                      )}
                    </div>
                    {repository.description && (
                      <p className="mt-1 line-clamp-2 text-xs font-medium text-muted">{repository.description}</p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-2xl border border-line p-4 text-sm text-muted">
                No repositories found for this GitHub account.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <a href={connectHref} className={buttonClasses({ variant: "secondary" })}>
              Reconnect GitHub
            </a>
            {error && !error.includes("expired") && (
              <Button variant="ghost" onClick={() => setReloadSignal((value) => value + 1)}>
                Try again
              </Button>
            )}
            <Button variant="danger" onClick={disconnect} disabled={disconnecting}>
              {disconnecting ? "Disconnecting…" : "Disconnect"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
