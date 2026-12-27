/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// Generates every Android launcher icon + splash drawable from PROXIMA's
// own website icon assets (public/icons/maskable-512.png) using sharp.
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const SOURCE = "public/icons/maskable-512.png";
const RES = "android/app/src/main/res";
const DARK = "#050505"; // The website icon asset's own solid background.

if (!existsSync(SOURCE)) {
  console.error(`Missing ${SOURCE}`);
  process.exit(1);
}

const launcherSizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const foregroundSizes = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
const splashSizes = {
  "drawable": 480,
  "drawable-land-hdpi": 960, "drawable-land-mdpi": 640, "drawable-land-xhdpi": 960,
  "drawable-land-xxhdpi": 1440, "drawable-land-xxxhdpi": 1920,
  "drawable-port-hdpi": 960, "drawable-port-mdpi": 640, "drawable-port-xhdpi": 960,
  "drawable-port-xxhdpi": 1440, "drawable-port-xxxhdpi": 1920,
};

async function main() {
  for (const [dpi, size] of Object.entries(launcherSizes)) {
    const dir = path.join(RES, `mipmap-${dpi}`);
    await fs.mkdir(dir, { recursive: true });
    const image = sharp(SOURCE).resize(size, size);
    await image.clone().png().toFile(path.join(dir, "ic_launcher.png"));
    await image.clone().png().toFile(path.join(dir, "ic_launcher_round.png"));
  }

  // Adaptive icon foreground: the website's maskable icon is designed with
  // the planet inside the safe zone, so it can be scaled directly.
  for (const [dpi, size] of Object.entries(foregroundSizes)) {
    const dir = path.join(RES, `mipmap-${dpi}`);
    await fs.mkdir(dir, { recursive: true });
    await sharp(SOURCE).resize(size, size).png().toFile(path.join(dir, "ic_launcher_foreground.png"));
  }

  // Splash: dark canvas with the centered hexagon motif.
  for (const [dirName, size] of Object.entries(splashSizes)) {
    const dir = path.join(RES, dirName);
    await fs.mkdir(dir, { recursive: true });
    const mark = Math.round(size * 0.42);
    const icon = await sharp(SOURCE).resize(mark, mark).png().toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: DARK } })
      .composite([{ input: icon, gravity: "center" }])
      .png()
      .toFile(path.join(dir, "splash.png"));
  }

  // values/colors.xml pins the adaptive background + splash color.
  await fs.writeFile(
    path.join(RES, "values", "colors.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <!-- Capacitor template theme colors (required by styles.xml), matched to PROXIMA's brand. -->
    <color name="colorPrimary">#5EC8F8</color>
    <color name="colorPrimaryDark">#0B0D12</color>
    <color name="colorAccent">#7DF3FF</color>
    <!-- Adaptive launcher icon background + splash: the website icon's own background. -->
    <color name="ic_launcher_background">#050505</color>
    <color name="splash_background">#050505</color>
</resources>
`,
  );
  console.log("Android icons + splash generated.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
