/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowClockwise, Key, SignOut } from "@phosphor-icons/react/ssr";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getAdminIdentity } from "@/lib/admin/guard";
import { ADMIN_KEY_MIN_LENGTH, getConfiguredAdminKey } from "@/lib/admin/key";
import { hasAdminKeySession } from "@/lib/admin/key-session";
import { db } from "@/lib/db";
import { site } from "@/lib/site";
import { AdminKeyForm } from "./key-form";
import { lockAdminKey } from "./actions";

export const metadata: Metadata = {
  title: "Admin key dashboard",
  description: `Key-protected overview dashboard for ${site.name}.`,
  robots: { index: false, follow: false },
};

const numberFmt = new Intl.NumberFormat();
const dateFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

const ownerLabel = (user: { name: string | null; email: string | null }) =>
  user.name ?? user.email ?? "Account";

const SOURCE_LABELS: Record<string, string> = {
  generated: "Generated",
  edited: "Edited",
  upload: "Upload",
};

function TopBar({ children }: { children: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-surface-solid shadow-glow">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Logo />
          <span className="hidden rounded-lg border border-line px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-subtle uppercase sm:inline">
            Adminkey
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">{children}</div>
      </div>
    </header>
  );
}

const ghostButton =
  "tap inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-fg";

/**
 * /admin/adminkey — a lightweight, key-gated overview dashboard.
 *
 * Access: either the server ADMIN_KEY (signed cookie after unlock) or an
 * existing administrator session (the designated account from /admin/login).
 * Read-only by design: account/role changes stay in the full /admin
 * dashboard, whose API routes require the administrator session itself.
 */
export default async function AdminKeyPage() {
  const configured = getConfiguredAdminKey();
  const [viaKey, adminIdentity] = await Promise.all([hasAdminKeySession(), getAdminIdentity()]);
  const unlocked = viaKey || Boolean(adminIdentity);

  if (!unlocked) {
    return (
      <div className="relative flex min-h-dvh flex-col pt-safe pr-safe pb-safe pl-safe">
        <TopBar>
          <ThemeToggle />
        </TopBar>

        <main id="main" className="relative z-10 flex flex-1 items-center justify-center px-4 py-10 sm:px-5">
          <section
            aria-labelledby="adminkey-title"
            className="w-full max-w-md animate-scale-in rounded-2xl glass p-6 sm:p-8"
          >
            <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold tracking-[0.3em] text-subtle uppercase">
              <Key weight="bold" className="size-3.5" aria-hidden />
              Restricted area
            </p>
            <h1 id="adminkey-title" className="mt-3 text-xl font-bold tracking-tight sm:text-2xl">
              Admin key dashboard
            </h1>

            {configured ? (
              <>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Enter the server admin key to open the overview. Never share this key — anyone
                  with it can view platform activity here.
                </p>
                <AdminKeyForm />
                <p className="mt-4 text-xs leading-relaxed text-subtle">
                  Have the designated administrator account instead?{" "}
                  <Link href="/admin/login" className="font-semibold text-fg underline underline-offset-2">
                    Sign in to Administration
                  </Link>
                  .
                </p>
              </>
            ) : (
              <div className="mt-4 flex flex-col gap-4">
                <p className="text-sm leading-relaxed text-muted">
                  This dashboard is not set up yet. Add an <strong className="text-fg">ADMIN_KEY</strong>{" "}
                  environment variable (at least {ADMIN_KEY_MIN_LENGTH} characters — use a long random
                  value from your password manager), then redeploy:
                </p>
                <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm leading-relaxed text-muted">
                  <li>Generate a long random key (32+ characters is ideal).</li>
                  <li>
                    In your host (e.g. Vercel → Project → Settings → Environment Variables) add{" "}
                    <code className="font-mono text-[13px] text-fg">ADMIN_KEY</code> for Production.
                  </li>
                  <li>Redeploy, then reload this page and unlock with that key.</li>
                </ol>
                <p className="text-xs leading-relaxed text-subtle">
                  Already have the designated administrator account?{" "}
                  <Link href="/admin/login" className="font-semibold text-fg underline underline-offset-2">
                    Open Administration
                  </Link>{" "}
                  — it works here too, no key needed.
                </p>
              </div>
            )}
          </section>
        </main>

        <footer className="relative z-10 px-5 py-4 text-center text-xs text-subtle sm:px-8">
          © {new Date().getFullYear()} {site.name} · {site.developer}
        </footer>
      </div>
    );
  }

  const [
    userCount,
    adminCount,
    conversationCount,
    messageCount,
    imageCount,
    generatedCount,
    editedCount,
    memoryCount,
    recentUsers,
    recentChats,
    recentImages,
  ] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "ADMIN" } }),
    db.conversation.count(),
    db.message.count(),
    db.imageAsset.count(),
    db.imageAsset.count({ where: { source: "generated" } }),
    db.imageAsset.count({ where: { source: "edited" } }),
    db.userMemory.count(),
    db.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
        _count: { select: { conversations: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    db.conversation.findMany({
      select: {
        id: true,
        title: true,
        updatedAt: true,
        user: { select: { name: true, email: true } },
        _count: { select: { messages: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
    db.imageAsset.findMany({
      select: {
        id: true,
        source: true,
        width: true,
        height: true,
        prompt: true,
        createdAt: true,
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 12,
    }),
  ]);

  const stats = [
    ["Accounts", userCount],
    ["Administrators", adminCount],
    ["Chats", conversationCount],
    ["Messages", messageCount],
    ["Pictures", imageCount],
    ["AI generated", generatedCount],
    ["AI edited", editedCount],
    ["Saved memories", memoryCount],
  ] as const;

  return (
    <div className="min-h-dvh">
      <TopBar>
        <ThemeToggle />
        <Link href="/admin/adminkey" className={ghostButton} aria-label="Refresh dashboard">
          <ArrowClockwise weight="bold" className="size-4" aria-hidden />
          <span className="hidden sm:inline">Refresh</span>
        </Link>
        {viaKey ? (
          <form action={lockAdminKey}>
            <button type="submit" className={ghostButton}>
              <SignOut weight="bold" className="size-4" aria-hidden />
              Lock
            </button>
          </form>
        ) : (
          <Link href="/admin" className={ghostButton}>
            Full Administration
          </Link>
        )}
      </TopBar>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
        <h1 className="text-xl font-bold tracking-tight sm:text-3xl">Admin key dashboard</h1>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
          Platform overview across {site.name}: accounts, chats and pictures. This view is
          read-only — promote, demote or delete accounts from{" "}
          <Link href="/admin" className="font-semibold text-fg underline underline-offset-2">
            Full Administration
          </Link>
          .
        </p>
        <p className="mt-1 text-xs text-subtle">
          {viaKey
            ? "Unlocked with the admin key — this session expires after 12 hours unless you lock it first."
            : "Opened with your administrator sign-in."}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-line bg-surface-solid p-3.5 sm:p-4">
              <dt className="text-[11px] font-semibold text-subtle sm:text-xs">{label}</dt>
              <dd className="mt-1 text-xl font-bold tabular-nums sm:text-2xl">{numberFmt.format(value)}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="recent-accounts-heading" className="mt-8">
          <h2 id="recent-accounts-heading" className="text-base font-bold">
            Recent accounts
          </h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-line bg-surface-solid">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs text-subtle">
                  <th scope="col" className="px-4 py-3 font-semibold">Account</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Role</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Chats</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Joined</th>
                </tr>
              </thead>
              <tbody>
                {recentUsers.map((user) => (
                  <tr key={user.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-3">
                      <p className="truncate font-semibold">{user.name ?? ownerLabel(user)}</p>
                      {user.name && <p className="truncate text-xs text-subtle">{ownerLabel(user)}</p>}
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
                    <td className="px-4 py-3 tabular-nums text-muted">{user._count.conversations}</td>
                    <td className="px-4 py-3 text-muted">{dateFmt.format(user.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {recentUsers.length === 0 && <p className="mt-3 text-sm text-subtle">No accounts yet.</p>}
        </section>

        <section aria-labelledby="recent-chats-heading" className="mt-8">
          <h2 id="recent-chats-heading" className="text-base font-bold">
            Recent chats
          </h2>
          {recentChats.length === 0 ? (
            <p className="mt-3 text-sm text-subtle">No chats yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-solid">
              {recentChats.map((chat) => (
                <li key={chat.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{chat.title}</p>
                    <p className="truncate text-xs text-subtle">{ownerLabel(chat.user)}</p>
                  </div>
                  <p className="shrink-0 text-right text-xs text-muted">
                    {chat._count.messages} {chat._count.messages === 1 ? "message" : "messages"}
                    <span className="block text-subtle">{dateFmt.format(chat.updatedAt)}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="recent-images-heading" className="mt-8">
          <h2 id="recent-images-heading" className="text-base font-bold">
            Recent pictures
          </h2>
          {recentImages.length === 0 ? (
            <p className="mt-3 text-sm text-subtle">No pictures yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface-solid">
              {recentImages.map((image) => (
                <li key={image.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <span
                        className={`shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase ${
                          image.source === "generated"
                            ? "border-[var(--accent)]/40 text-[var(--accent)]"
                            : "border-line text-subtle"
                        }`}
                      >
                        {SOURCE_LABELS[image.source] ?? image.source}
                      </span>
                      <span className="tabular-nums text-muted">
                        {image.width} × {image.height}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-subtle">
                      {image.prompt ? `“${image.prompt}” · ` : ""}
                      {ownerLabel(image.user)}
                    </p>
                  </div>
                  <p className="shrink-0 text-xs text-muted">{dateFmt.format(image.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
