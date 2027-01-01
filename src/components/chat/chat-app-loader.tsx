"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import dynamic from "next/dynamic";
import type { ChatAppProps } from "./chat-app";

// The chat screen is substantial; keep its feature code out of the initial
// page chunk while the server-rendered shell and loading state arrive.
const ChatApp = dynamic(() => import("./chat-app").then((module) => module.ChatApp), {
  loading: () => (
    <div role="status" aria-label="Loading chat" className="flex h-full min-h-0 flex-col bg-background">
      <span className="sr-only">Loading chat…</span>
      <div aria-hidden className="h-16 shrink-0 border-b border-line" />
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-end gap-4 p-6">
        <div className="h-24 animate-pulse rounded-2xl bg-surface-hover motion-reduce:animate-none" />
        <div className="h-20 animate-pulse rounded-2xl bg-surface-hover motion-reduce:animate-none" />
      </div>
    </div>
  ),
});

export function ChatAppLoader(props: ChatAppProps) {
  return <ChatApp {...props} />;
}
