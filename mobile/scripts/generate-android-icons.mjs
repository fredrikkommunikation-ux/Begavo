import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve("android/app/src/main/res");
// Use BEGAVO's original illustrated logo already stored in the repository.
const masterPath = path.resolve("../1000000872.webp");
const master = await fs.readFile(masterPath);

// Google Play Console requires a square 512×512 PNG listing icon.
// Preserve the full original illustration on a white background without cropping.
const playStoreIcon = await sharp(master)
  .resize(512, 512, {
    fit: "contain",
    background: { r: 255, g: 255, b: 255, alpha: 1 }
  })
  .png()
  .toBuffer();
const listingDir = path.resolve("store-listing");
await fs.mkdir(listingDir, { recursive: true });
await fs.writeFile(path.join(listingDir, "begavo-play-icon.png"), playStoreIcon);

const densities = [
  ["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]
];

for (const [density, size] of densities) {
  const dir = path.join(root, `mipmap-${density}`);
  await fs.mkdir(dir, { recursive: true });

  // Preserve the complete original illustration; never crop off vehicles,
  // products, the circular arrows, or the BEGAVO wordmark.
  const square = await sharp(master)
    .resize(size, size, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer();

  // Android adaptive icons use a 108dp canvas with a 66dp central safe zone.
  // Keep the complete 3:2 BEGAVO artwork inside that safe zone so launchers
  // can apply their circular/squircle masks without cutting off the wordmark.
  const foregroundSize = Math.round(size * 2.25);
  const safeArtworkSize = Math.round(size * 1.375);
  const foregroundArtwork = await sharp(master)
    .resize(safeArtworkSize, safeArtworkSize, {
      fit: "contain",
      background: { r: 255, g: 255, b: 255, alpha: 1 }
    })
    .png()
    .toBuffer();
  const foreground = await sharp({
    create: {
      width: foregroundSize,
      height: foregroundSize,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 }
    }
  })
    .composite([{
      input: foregroundArtwork,
      left: Math.round((foregroundSize - safeArtworkSize) / 2),
      top: Math.round((foregroundSize - safeArtworkSize) / 2)
    }])
    .png()
    .toBuffer();

  await fs.writeFile(path.join(dir, "ic_launcher.png"), square);
  await fs.writeFile(path.join(dir, "ic_launcher_round.png"), square);
  await fs.writeFile(path.join(dir, "ic_launcher_foreground.png"), foreground);
}

const adaptiveDir = path.join(root, "mipmap-anydpi-v26");
await fs.mkdir(adaptiveDir, { recursive: true });
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/white"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
await fs.writeFile(path.join(adaptiveDir, "ic_launcher.xml"), adaptive);
await fs.writeFile(path.join(adaptiveDir, "ic_launcher_round.xml"), adaptive);
console.log("Original BEGAVO illustrated logo installed for all Android launcher densities.");
