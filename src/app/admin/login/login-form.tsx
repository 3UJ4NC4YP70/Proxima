"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useActionState } from "react";
import { WarningCircle } from "@phosphor-icons/react";
import { adminSignIn, type AdminLoginState } from "./actions";

const initialState: AdminLoginState = { status: "idle" };

/** Email + password form for the administrator account. */
export function AdminLoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, action, pending] = useActionState(adminSignIn, initialState);

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold tracking-wide text-muted">Email</span>
        <input
          type="email"
          name="email"
          required
          autoComplete="username"
          autoCapitalize="off"
          spellCheck={false}
          className="input"
          placeholder="admin@example.com"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold tracking-wide text-muted">Password</span>
        <input
          type="password"
          name="password"
          required
          autoComplete="current-password"
          className="input"
          placeholder="••••••••••••"
        />
      </label>

      {state.status === "error" && state.message && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-700 dark:text-red-300">
          <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden />
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="tap mt-1 inline-flex h-11 items-center justify-center rounded-xl bg-inverse px-5 text-sm font-semibold text-on-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
