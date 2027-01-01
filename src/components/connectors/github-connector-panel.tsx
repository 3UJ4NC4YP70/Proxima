"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { GithubLogo } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/chat/client/api";
import type { GithubConnectorStatus } from "@/lib/connectors/types";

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
      return "Connect GitHub before accessing repositories.";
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

/** Settings only needs the connection state; repository selection lives in Agent mode. */
export function GithubConnectorPanel({
  initialStatus,
  returnTo = DEFAULT_RETURN_TO,
}: {
  /** Settings supplies the server-loaded status to avoid a loading flash. */
  initialStatus?: GithubConnectorStatus;
  returnTo?: string;
}) {
  const [status, setStatus] = useState<GithubConnectorStatus | null>(initialStatus ?? null);
  const [loading, setLoading] = useState(!initialStatus);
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
    } catch (disconnectError) {
      setError(apiErrorMessage(disconnectError));
    } finally {
      setDisconnecting(false);
    }
  };

  if (loading || !status) {
    return (
      <div className="flex items-center gap-2 text-[13px] text-muted sm:text-sm" role="status">
        <Spinner label="Checking GitHub connection" />
        Checking GitHub connection…
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {error && (
        <p role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 p-2.5 text-[13px] font-semibold text-red-700 dark:text-red-300 sm:p-3 sm:text-sm">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-surface-hover sm:size-10 sm:rounded-2xl">
            <GithubLogo weight="fill" className="size-5" aria-hidden />
          </span>
          <div>
            <p className="text-sm font-extrabold sm:text-base">
              {status.connected ? "GitHub connected" : "GitHub not connected"}
            </p>
            <p className="text-[13px] text-muted sm:text-sm">
              {status.connected
                ? `@${status.login ?? "github-user"}`
                : "Connect GitHub to use repository tools in Agent mode."}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold sm:px-3 sm:py-1 sm:text-xs ${
            status.connected
              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-line bg-surface-hover text-muted"
          }`}
        >
          {status.connected ? "On" : "Off"}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {status.connected ? (
          <Button variant="danger" onClick={disconnect} disabled={disconnecting}>
            {disconnecting ? "Disconnecting…" : "Disconnect"}
          </Button>
        ) : status.configured ? (
          <a href={connectHref} className={buttonClasses(undefined, "shrink-0")}>
            <GithubLogo weight="fill" className="size-4" aria-hidden />
            Connect GitHub
          </a>
        ) : (
          <p className="text-sm font-semibold text-muted">GitHub connector isn&apos;t configured yet.</p>
        )}
        {error && (
          <Button variant="ghost" onClick={() => setReloadSignal((value) => value + 1)}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
