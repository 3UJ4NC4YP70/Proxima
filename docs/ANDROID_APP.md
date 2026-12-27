# PROXIMA Android App

PROXIMA ships as a native Android app built with [Capacitor](https://capacitorjs.com):
a real Android APK that runs `https://sujanailabs.vercel.app` inside a native
WebView with the PROXIMA launcher icon, dark splash screen, and no browser bars.
Because the web app is server-rendered (auth, database, AI, real Linux shell),
the app loads the deployed site — there is nothing extra to host.

## What is in the repo

| Path | Purpose |
|---|---|
| `capacitor.config.ts` | App id `com.sujanailabs.proxima`, app name `Proxima`, server URL, splash config |
| `android/` | Complete native Android project (Gradle wrapper included) |
| `scripts/generate-android-icons.mjs` | Regenerates every launcher icon + splash from the website's own `public/icons/maskable-512.png` |
| `public/icons/`, `src/app/manifest.ts` | PWA manifest — "Install app" from the browser also works today |

## Build the APK (one-time setup + one command)

Prerequisites: any computer with **Android Studio** (includes the SDK + JDK 17)
— or a plain JDK 17 + Android SDK with `ANDROID_HOME` set.

1. Install dependencies: `npm ci`
2. Sync the native project (after any `capacitor.config.ts` change):
   ```bash
   npx cap sync android
   ```
3. Build the installable APK:
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
4. The APK lands at
   `android/app/build/outputs/apk/debug/app-debug.apk` — copy it to your phone
   and install it (enable "Install unknown apps" for your file manager).

Or open `android/` in Android Studio and press **Run ▶** with a phone connected.

## Release build (Play Store)

```bash
cd android
keytool -genkey -v -keystore proxima-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias proxima
./gradlew assembleRelease
# sign with your keystore (Android Studio: Build → Generate Signed App Bundle/APK)
```

Keep `proxima-release.jks` private and backed up — Play updates require the same key.
For Play Store upload prefer `bundleRelease`, which produces an `.aab`.

## Updating the icon or splash

The app icon IS the website icon (`public/icons/maskable-512.png` — the white
ringed planet). When you change the website icon:

1. Update `public/icons/maskable-512.png` (and friends) as usual.
2. `node scripts/generate-android-icons.mjs`
3. `npx cap sync android`, then rebuild.

## Notes & caveats

- **Sign-in inside the app:** Google may refuse OAuth in embedded WebViews. If
  Google sign-in shows a blocked-browser error, use email magic link or GitHub
  sign-in (both work in the app), or the PWA install below.
- **Backend envs on Vercel are unchanged** — the app and website share the same
  database, sessions, and PROXIMA's real Linux shell.
- **Offline:** the WebView needs connectivity; there is no bundled offline UI.
- **Staging builds:** `CAP_SERVER_URL=https://<preview-url>.vercel.app npx cap sync android`
  before building, or edit `server.url` in `capacitor.config.ts`.
- **Zero-config alternative (no APK):** the site is already a PWA — open
  `https://sujanailabs.vercel.app` in Chrome and choose **Install app** to get
  the same fullscreen, own-icon experience.
