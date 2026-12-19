import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

const webRoot = new URL("../www/", import.meta.url);
const html = await readFile(new URL("index.html", webRoot), "utf8");
const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));

assert.equal(config.appId, "se.begavo.app");
assert.equal(config.appName, "BEGAVO");
assert.equal(config.webDir, "www");
assert.match(html, /<meta name="viewport"/i, "Mobile viewport metadata must exist");
assert.match(html, /@supabase\\/supabase-js/i, "The existing Supabase client must remain available");
assert.match(html, /adForm|Skapa annons/i, "The existing ad creation experience must be included");
assert.match(html, /Mina annonser|member/i, "The existing account/listings experience must be included");

// The mobile build must carry BEGAVO's existing owner/admin entry points.
assert.match(html, /id="adminToolsButton"/i, "Admin tools entry point must be included");
assert.match(html, /id="accountingButton"/i, "Economy/admin entry point must be included");
assert.match(html, /id="clickAnalyticsButton"/i, "Admin click analytics entry point must be included");

// Admin visibility and access must use trusted app_metadata and server-side owner verification.
assert.match(html, /user\\.app_metadata\\?\\.role\\s*===\\s*["']admin["']/i, "Admin menu must check trusted app_metadata");
assert.match(html, /session\\.user\\.app_metadata\\?\\.role\\s*!==\\s*["']admin["']/i, "Admin panel must reject non-admin sessions");
assert.match(html, /rpc\\(["']begavo_admin_dashboard["']\\)/i, "Admin panel must verify owner access on the server");
assert.match(html, /functions\\/v1\\/begavo-admin-portal/i, "Private admin portal must load through its authenticated endpoint");

// Every local root-level page linked from the home screen must be present in the app bundle.
const bundleFiles = new Set(await readdir(webRoot));
const localReferences = [...html.matchAll(/(?:href|src)=["']([^"'#]+)["']/gi)]
  .map((match) => match[1])
  .filter((value) => !/^(?:[a-z]+:|\\/\\/|#)/i.test(value))
  .map((value) => decodeURIComponent(value.split(/[?#]/, 1)[0]))
  .filter((value) => value && value !== "./" && !value.startsWith("../"));

const missing = localReferences.filter((value) => {
  const clean = value.replace(/^\\//, "");
  return clean.includes("/") || !bundleFiles.has(clean);
});
assert.deepEqual([...new Set(missing)], [], "All linked local pages/assets must be included in the mobile bundle");

console.log("BEGAVO mobile and admin smoke checks passed.");
