/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { PrismaAdapter } from "@auth/prisma-adapter";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import type { Provider } from "next-auth/providers";
import Resend from "next-auth/providers/resend";
import { authConfig } from "@/auth.config";
import { authenticateAdmin } from "@/lib/admin/authorize";
import { db } from "@/lib/db";
import { isEmailLoginEnabled } from "@/lib/env";

/**
 * Full Auth.js setup (server only).
 *
 * Google login: always on.
 * Email magic-link: READY but OFF. It switches on automatically when you add
 *   AUTH_RESEND_KEY and AUTH_EMAIL_FROM to your environment (see docs/ACCOUNTS.md → D).
 * Admin login: password credentials for the ONE designated administrator
 *   account (see src/lib/admin/config.ts + docs/ADMIN.md). This provider only
 *   exists in the full instance — the light proxy config never sees it.
 */
const providers: Provider[] = [...authConfig.providers];

if (isEmailLoginEnabled()) {
  providers.push(
    Resend({
      apiKey: process.env.AUTH_RESEND_KEY,
      from: process.env.AUTH_EMAIL_FROM,
    }),
  );
}

providers.push(
  Credentials({
    id: "admin",
    name: "Administrator",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    // Every check lives server-side (designated email + ADMIN role + scrypt).
    // Returns null → generic "invalid credentials" — no hint about which failed.
    async authorize(credentials) {
      const email = typeof credentials?.email === "string" ? credentials.email : null;
      const password = typeof credentials?.password === "string" ? credentials.password : null;
      return authenticateAdmin(email, password);
    },
  }),
);

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  adapter: PrismaAdapter(db),
  providers,
});
