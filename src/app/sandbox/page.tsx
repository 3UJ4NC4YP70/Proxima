/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { SandboxClientShell } from "@/components/sandbox/sandbox-client-shell";
import { requireUser } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "Code Sandbox — PROXIMA",
  description: "Full-screen live code sandbox, responsive preview, and command prompt for PROXIMA projects.",
  robots: { index: false, follow: false },
};

export default async function SandboxPage() {
  await requireUser("/sandbox");
  return <SandboxClientShell />;
}
