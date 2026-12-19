import { cp, mkdir, access, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(here, "..");
const repoRoot = path.resolve(mobileRoot, "..");
const webRoot = path.join(mobileRoot, "www");

await mkdir(webRoot, { recursive: true });

const requiredFiles = ["index.html"];
const optionalFiles = [
  "integritet.html",
  "om-oss.html",
  "kunskap.html",
  "villkor.html",
  "1000000872.webp"
];

for (const file of requiredFiles) {
  const source = path.join(repoRoot, file);
  await access(source);
  await copyFile(source, path.join(webRoot, file));
}

for (const file of optionalFiles) {
  const source = path.join(repoRoot, file);
  try {
    await access(source);
    await copyFile(source, path.join(webRoot, file));
  } catch {
    // Optional public pages/assets may not exist in every repository revision.
  }
}

console.log("BEGAVO web assets prepared in mobile/www.");
