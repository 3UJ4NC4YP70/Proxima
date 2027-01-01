"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowClockwise, SignOut, Trash, UserMinus, UserPlus, WarningCircle } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { adminSignOut } from "@/app/admin/actions";

type AdminUser = {
  id: string;
  email: string | null;
  name: string | null;
  image: string | null;
  role: "USER" | "ADMIN";
  createdAt: string;
  conversationCount: number;
};

type Stats = { users: number; admins: number; conversations: number; messages: number };

type Notice = { kind: "error" | "success"; text: string } | null;

/** Google accounts always have an email; be defensive anyway. */
const label = (user: AdminUser) => user.email ?? user.name ?? "Unnamed account";

/**
 * Interactive parts of the admin dashboard. Data is loaded server-side;
 * mutations go through the guarded /api/admin/* routes (same-origin,
 * role re-checked in the database on every call).
 */
export function AdminDashboard({ stats, users }: { stats: Stats; users: AdminUser[] }) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState<AdminUser | null>(null);

  const run = useCallback(
    async (id: string, action: () => Promise<Response>, okMessage: string) => {
      setBusyId(id);
      setNotice(null);
      try {
        const res = await action();
        const body = (await res.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        if (!res.ok) {
          setNotice({ kind: "error", text: body?.error?.message ?? "The request failed. Please try again." });
          return;
        }
        setNotice({ kind: "success", text: okMessage });
        router.refresh();
      } catch {
        setNotice({ kind: "error", text: "Network error — the request did not reach the server." });
      } finally {
        setBusyId(null);
      }
    },
    [router],
  );

  const changeRole = (user: AdminUser) => {
    const next = user.role === "ADMIN" ? "USER" : "ADMIN";
    void run(
      user.id,
      () =>
        fetch(`/api/admin/users/${user.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: next }),
        }),
      next === "ADMIN" ? `${label(user)} is now an administrator.` : `${label(user)} is now a regular user.`,
    );
  };

  const deleteUser = (user: AdminUser) => {
    void run(
      user.id,
      () => fetch(`/api/admin/users/${user.id}`, { method: "DELETE" }),
      `${label(user)} was deleted.`,
    );
    setShowDelete(null);
  };

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-bg">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <div className="flex items-center gap-3">
            <Logo />
            <span className="measure hidden rounded-sm border border-line px-1.5 py-0.5 text-subtle sm:inline">
              Administration
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <form action={adminSignOut}>
              <button
                type="submit"
                className="tap inline-flex items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
              >
                <SignOut weight="bold" className="size-4" aria-hidden />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8">
        <p className="measure text-subtle">operator console</p>
        <h1 className="display mt-2 text-[clamp(1.9rem,5vw,2.7rem)] leading-none">Administration</h1>
        <p className="mt-2.5 max-w-[60ch] text-[13.5px] text-muted">
          Manage accounts and platform totals. Every action here re-verifies your administrator role
          on the server.
        </p>

        {notice && (
          <p
            role="status"
            className={`mt-5 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
              notice.kind === "error"
                ? "border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400"
                : "border-line bg-surface-hover text-fg"
            }`}
          >
            {notice.kind === "error" && (
              <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden />
            )}
            {notice.text}
          </p>
        )}

        {/* Platform totals */}
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["Accounts", stats.users],
              ["Administrators", stats.admins],
              ["Chats", stats.conversations],
              ["Messages", stats.messages],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-line bg-surface-solid p-4">
              <dt className="text-xs font-semibold text-subtle">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>

        {/* Accounts */}
        <section aria-labelledby="accounts-heading" className="mt-8">
          <div className="flex items-center justify-between gap-3">
            <h2 id="accounts-heading" className="text-base font-bold">
              Accounts
            </h2>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="tap inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg"
            >
              <ArrowClockwise weight="bold" className="size-3.5" aria-hidden />
              Refresh
            </button>
          </div>

          <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-surface-solid">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-subtle">
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Account
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Role
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Chats
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Joined
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="truncate font-semibold">{user.name ?? label(user)}</p>
                      {user.name && <p className="truncate text-xs text-subtle">{label(user)}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase ${
                          user.role === "ADMIN"
                            ? "border-[var(--accent)]/40 text-[var(--accent)]"
                            : "border-line text-subtle"
                        }`}
                      >
                        {user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-muted">{user.conversationCount}</td>
                    <td className="px-4 py-3 text-muted">
                      {new Date(user.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => changeRole(user)}
                          disabled={busyId === user.id}
                          title={user.role === "ADMIN" ? "Demote to user" : "Promote to admin"}
                          aria-label={
                            user.role === "ADMIN"
                              ? `Demote ${label(user)} to user`
                              : `Promote ${label(user)} to admin`
                          }
                          className="tap inline-flex items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg disabled:opacity-50"
                        >
                          {user.role === "ADMIN" ? (
                            <UserMinus weight="bold" className="size-3.5" aria-hidden />
                          ) : (
                            <UserPlus weight="bold" className="size-3.5" aria-hidden />
                          )}
                          {user.role === "ADMIN" ? "Demote" : "Promote"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowDelete(user)}
                          disabled={busyId === user.id}
                          aria-label={`Delete ${label(user)}`}
                          className="tap inline-flex items-center rounded-lg border border-line px-2.5 text-xs font-semibold text-red-600 transition-colors duration-200 hover:bg-red-500/10 disabled:opacity-50 dark:text-red-400"
                        >
                          <Trash weight="bold" className="size-3.5" aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.length === 0 && (
            <p className="mt-3 text-sm text-subtle">No accounts found.</p>
          )}
        </section>

        {/* Delete confirmation */}
        {showDelete && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Delete ${label(showDelete)}`}
            className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-5"
          >
            <div className="w-full max-w-sm rounded-2xl border border-line bg-surface-solid p-6 shadow-2xl">
              <h3 className="text-base font-bold">Delete this account?</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                <span className="font-semibold text-fg">{label(showDelete)}</span> and all of its chats
                will be permanently removed. This cannot be undone.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setShowDelete(null)}>
                  Cancel
                </Button>
                <Button variant="danger" onClick={() => deleteUser(showDelete)} disabled={busyId === showDelete.id}>
                  {busyId === showDelete.id ? "Deleting…" : "Delete account"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
