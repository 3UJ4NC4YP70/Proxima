/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // Server modules import "server-only"; in tests that guard isn't needed.
      "server-only": fileURLToPath(new URL("./src/test/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: [
      "src/**/*.test.{ts,tsx,js,jsx}",
      "src/**/*.spec.{js,jsx}",
      "src/**/*.integration.{js,jsx}",
    ],
    css: false,
    // Database tests start an in-memory Postgres; give them time.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
