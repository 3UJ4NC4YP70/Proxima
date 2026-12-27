"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useActionState, useState } from "react";
import { Eye, EyeSlash, WarningCircle } from "@phosphor-icons/react";
import { unlockWithAdminKey, type AdminKeyState } from "./actions";

const initialState: AdminKeyState = { status: "idle" };

/** Admin-key entry for the /admin/adminkey dashboard (verified server-side). */
export function AdminKeyForm() {
  const [state, action, pending] = useActionState(unlockWithAdminKey, initialState);
  const [showKey, setShowKey] = useState(false);

  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold tracking-wide text-muted">Admin key</span>
        <span className="relative">
          <input
            id="adminkey"
            name="key"
            type={showKey ? "text" : "password"}
            required
            autoComplete="current-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="input pr-11"
            placeholder="Enter the ADMIN_KEY value"
          />
          <button
            type="button"
            onClick={() => setShowKey((shown) => !shown)}
            aria-label={showKey ? "Hide admin key" : "Show admin key"}
            aria-pressed={showKey}
            className="tap absolute top-1/2 right-1 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-subtle transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
          >
            {showKey ? (
              <EyeSlash weight="bold" className="size-4" aria-hidden />
            ) : (
              <Eye weight="bold" className="size-4" aria-hidden />
            )}
          </button>
        </span>
      </label>

      {state.status === "error" && state.message && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2.5 text-sm font-semibold text-red-700 dark:text-red-300"
        >
          <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden />
          {state.message}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="tap mt-1 inline-flex h-11 items-center justify-center rounded-xl bg-inverse px-5 text-sm font-semibold text-on-inverse transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Unlocking…" : "Unlock dashboard"}
      </button>
    </form>
  );
}
