import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(here, "..");
const repoRoot = path.resolve(mobileRoot, "..");
const webSource = path.join(repoRoot, "site");
const webRoot = path.join(mobileRoot, "www");

await readdir(webSource);
await rm(webRoot, { recursive: true, force: true });
await mkdir(path.dirname(webRoot), { recursive: true });

// Mirror the exact static-site directory configured for the production Cloudflare Worker.
await cp(webSource, webRoot, { recursive: true });

const files = await readdir(webRoot);
if (!files.includes("index.html")) {
  throw new Error("The production site bundle is missing site/index.html.");
}

console.log("Prepared the complete site/ production web bundle for BEGAVO mobile.");
