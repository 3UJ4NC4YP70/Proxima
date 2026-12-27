/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor configuration for the PROXIMA Android app.
 *
 * The web app is server-rendered (auth, database, API routes), so the native
 * Android shell loads the deployed PROXIMA site instead of bundling static
 * files. Build the APK with:  cd android && ./gradlew assembleDebug
 *
 * See docs/ANDROID_APP.md for the full guide.
 */
const config: CapacitorConfig = {
  appId: "com.sujanailabs.proxima",
  appName: "Proxima",
  // webDir contents are copied into the APK but the app loads server.url below.
  webDir: "public",
  server: {
    // PROXIMA's deployed production site (override with CAP_SERVER_URL env
    // when building a staging APK).
    url: process.env.CAP_SERVER_URL || "https://sujanailabs.vercel.app",
    // Never allow cleartext HTTP; production traffic is HTTPS-only.
    cleartext: false,
    // OAuth round-trips and Vercel deployment aliases stay inside the app.
    allowNavigation: [
      "https://sujanailabs.vercel.app",
      "https://*.vercel.app",
      "https://accounts.google.com",
      "https://github.com",
      "https://api.github.com",
    ],
  },
  android: {
    // Match the site's dark theme surface so the launch screen never flashes white.
    backgroundColor: "#050505",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    appendUserAgent: " ProximaAndroid/1.0.0",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 900,
      launchAutoHide: true,
      backgroundColor: "#050505",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: false,
    },
  },
};

export default config;
