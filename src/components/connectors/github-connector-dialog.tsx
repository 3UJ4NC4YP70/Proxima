"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { Dialog } from "@/components/ui/dialog";
import { GithubConnectorPanel } from "./github-connector-panel";

/** Chat entry point for the same GitHub connector used in Settings. */
export function GithubConnectorDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="GitHub connector"
      description="Connect GitHub to access your repositories."
      className="max-w-2xl"
    >
      {open && <GithubConnectorPanel returnTo="/app" />}
    </Dialog>
  );
}
