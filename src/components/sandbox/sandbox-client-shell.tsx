"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import dynamic from "next/dynamic";
import { site } from "@/lib/site";

const SandboxWorkspace = dynamic(
  () => import("./sandbox-workspace").then((m) => m.SandboxWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 bg-bg text-fg">
        <div className="size-8 animate-spin rounded-full border-2 border-line border-t-fg" />
        <p className="text-xs font-extrabold tracking-widest text-subtle uppercase">
          Opening {site.shortName} Sandbox…
        </p>
      </div>
    ),
  },
);

export function SandboxClientShell() {
  return <SandboxWorkspace />;
}
