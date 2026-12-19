import { cp, mkdir, readdir, stat, access, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(here, "..");
const repoRoot = path.resolve(mobileRoot, "..");
const webRoot = path.join(mobileRoot, "www");

await mkdir(webRoot, { recursive: true });

const entries = await readdir(repoRoot, { withFileTypes: true });
const allowedExtensions = new Set([
  ".html", ".css", ".js", ".mjs", ".json", ".webp", ".png", ".jpg",
  ".jpeg", ".svg", ".ico", ".woff", ".woff2", ".ttf"
]);

let copied = 0;
for (const entry of entries) {
  if (!entry.isFile()) continue;
  const extension = path.extname(entry.name).toLowerCase();
  if (!allowedExtensions.has(extension)) continue;
  await copyFile(path.join(repoRoot, entry.name), path.join(webRoot, entry.name));
  copied++;
}

if (!entries.some((entry) => entry.isFile() && entry.name === "index.html")) {
  throw new Error("The main BEGAVO index.html is missing.");
}

console.log(`Prepared ${copied} BEGAVO web files in mobile/www.`);
