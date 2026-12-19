import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = path.resolve("android/app/src/main/res");
const masterPath = path.resolve("store-listing/begavo-play-icon-master.svg");
const master = await fs.readFile(masterPath);
const foregroundSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="432" height="432" viewBox="0 0 432 432">
<defs>
 <linearGradient id="silver" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f5f7"/><stop offset=".52" stop-color="#cfd3d8"/><stop offset="1" stop-color="#9da3ab"/></linearGradient>
 <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5e1a5"/><stop offset=".55" stop-color="#d7b86d"/><stop offset="1" stop-color="#b58c3f"/></linearGradient>
</defs>
<text x="216" y="238" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="82" font-weight="700" letter-spacing="-5"><tspan fill="url(#silver)">BEGA</tspan><tspan fill="url(#gold)">VO</tspan></text>
<path d="M75 278H357" stroke="url(#gold)" stroke-width="4" opacity=".9"/>
</svg>`);
const densities = [
  ["mdpi", 48], ["hdpi", 72], ["xhdpi", 96], ["xxhdpi", 144], ["xxxhdpi", 192]
];
for (const [density, size] of densities) {
  const dir = path.join(root, `mipmap-${density}`);
  await fs.mkdir(dir, { recursive: true });
  const square = await sharp(master).resize(size, size, { fit: "cover" }).png().toBuffer();
  const foregroundSize = Math.round(size * 2.25); // Android adaptive foreground: 108 dp per density.
  const foreground = await sharp(foregroundSvg).resize(foregroundSize, foregroundSize, { fit: "contain" }).png().toBuffer();
  await fs.writeFile(path.join(dir, "ic_launcher.png"), square);
  await fs.writeFile(path.join(dir, "ic_launcher_round.png"), square);
  await fs.writeFile(path.join(dir, "ic_launcher_foreground.png"), foreground);
}
const adaptiveDir = path.join(root, "mipmap-anydpi-v26");
await fs.mkdir(adaptiveDir, { recursive: true });
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/black"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
await fs.writeFile(path.join(adaptiveDir, "ic_launcher.xml"), adaptive);
await fs.writeFile(path.join(adaptiveDir, "ic_launcher_round.xml"), adaptive);
console.log("BEGAVO launcher icons generated for all Android densities.");
