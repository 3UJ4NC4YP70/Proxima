/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";

import { SandboxProofClient } from "@/components/sandbox/sandbox-proof-client";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Cloud Sandbox Proof — PROXIMA",
  description: "Verify real Linux execution through PROXIMA's configured cloud sandbox provider.",
  robots: { index: false, follow: false },
};

export default async function SandboxProofPage() {
  await requireUser("/sandbox/proof");
  return <SandboxProofClient />;
}
