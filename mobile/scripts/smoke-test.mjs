import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const html = await readFile(new URL("../www/index.html", import.meta.url), "utf8");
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

console.log("BEGAVO mobile and admin smoke checks passed.");
