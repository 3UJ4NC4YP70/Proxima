"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import Link from "next/link";
import { useState } from "react";

import type { CloudSandboxProviderId, SandboxProof } from "@/lib/cloud/sandbox/types";

type ProofResponse = { provider: CloudSandboxProviderId; proof: SandboxProof };

export function SandboxProofClient() {
  const [running, setRunning] = useState(false);
  const [proof, setProof] = useState<SandboxProof | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runProof() {
    setRunning(true);
    setError(null);
    setProof(null);
    try {
      const response = await fetch("/api/cloud-sandbox/proof", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = (await response.json()) as ProofResponse & {
        error?: { message?: string };
      };
      if (!response.ok) {
        throw new Error(data.error?.message ?? "The cloud proof failed.");
      }
      setProof(data.proof);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The cloud proof failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <main className="min-h-dvh bg-bg px-4 py-8 text-fg sm:px-6 sm:py-12">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.24em] text-subtle uppercase">
              Cloud Sandbox
            </p>
            <h1 className="display mt-2 text-[1.8rem] leading-tight sm:text-[2.1rem]">Real cloud proof</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
              Run a real Linux workspace through PROXIMA&apos;s configured cloud provider. This checks stdout,
              stderr, exit codes, and file read-back end to end.
            </p>
          </div>
          <Link
            href="/sandbox"
            className="tap rounded-xl border border-line px-3 py-2 text-xs font-bold text-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            Back to sandbox
          </Link>
        </header>

        <section className="flex flex-col gap-4 rounded-lg border border-line bg-plate p-4 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={runProof}
              disabled={running}
              className="tap rounded-xl bg-inverse px-4 py-3 text-sm font-semibold text-on-inverse transition-opacity disabled:cursor-wait disabled:opacity-60"
            >
              {running ? "Running real Linux proof…" : "Run cloud sandbox proof"}
            </button>
            <p className="text-xs text-subtle">
              Uses the configured provider&apos;s resources. Limit: one proof per hour.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="border-danger/30 bg-danger/10 text-danger rounded-xl border px-3 py-3 text-sm font-semibold"
            >
              {error}
            </p>
          )}

          {proof && (
            <div className="flex flex-col gap-4">
              <p
                role="status"
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-sm font-semibold text-emerald-600 dark:text-emerald-400"
              >
                Real cloud sandbox proof passed.
              </p>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <ProofItem label="Sandbox" value={proof.sandboxName} />
                <ProofItem label="Provider" value={proof.provider} />
                <ProofItem label="Verified" value={new Date(proof.verifiedAt).toLocaleString()} />
                <ProofItem label="Linux" value={proof.linux} />
                <ProofItem label="Node.js" value={proof.nodeVersion} />
                <ProofItem label="npm" value={proof.npmVersion} />
                <ProofItem label="Python" value={proof.pythonVersion} />
              </dl>
              <div className="overflow-hidden rounded-xl border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-hover text-[10px] tracking-widest text-subtle uppercase">
                    <tr>
                      <th className="px-3 py-2">File</th>
                      <th className="px-3 py-2">Created by</th>
                      <th className="px-3 py-2">SHA-256</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proof.files.map((file) => (
                      <tr key={file.path} className="border-t border-line align-top">
                        <td className="px-3 py-2 font-mono text-[11px]">{file.path}</td>
                        <td className="px-3 py-2">{file.createdBy}</td>
                        <td className="px-3 py-2 font-mono text-[10px] break-all">{file.sha256}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer text-xs font-semibold text-muted">Raw proof JSON</summary>
                <pre className="mt-3 max-h-96 overflow-auto rounded-lg bg-surface-hover p-3 text-[10px] leading-relaxed break-all whitespace-pre-wrap">
                  {JSON.stringify(proof, null, 2)}
                </pre>
              </details>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function ProofItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line p-3">
      <dt className="text-[10px] font-semibold tracking-[0.18em] text-subtle uppercase">{label}</dt>
      <dd className="mt-1 text-sm font-semibold break-words">{value}</dd>
    </div>
  );
}
