import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";

const webRoot = new URL("../www/", import.meta.url);
const html = await readFile(new URL("index.html", webRoot), "utf8");
const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));

assert.equal(config.appId, "se.begavo.app");
assert.equal(config.appName, "BEGAVO");
assert.equal(config.webDir, "www");
assert.match(html, /<meta name="viewport"/i, "Mobile viewport metadata must exist");
assert.ok(html.includes("@supabase/supabase-js"), "The existing Supabase client must remain available");
assert.match(html, /adForm|Skapa annons/i, "The existing ad creation experience must be included");
assert.match(html, /Mina annonser|member/i, "The existing account/listings experience must be included");

// The mobile build must carry BEGAVO's existing owner/admin entry points.
assert.ok(html.includes('id="adminToolsButton"'), "Admin tools entry point must be included");
assert.ok(html.includes('id="accountingButton"'), "Economy/admin entry point must be included");
assert.ok(html.includes('id="clickAnalyticsButton"'), "Admin click analytics entry point must be included");

// Admin visibility and access must use trusted app_metadata and server-side owner verification.
assert.ok(html.includes('user.app_metadata?.role === "admin"'), "Admin menu must check trusted app_metadata");
assert.ok(html.includes('session.user.app_metadata?.role !== "admin"'), "Admin panel must reject non-admin sessions");
assert.ok(html.includes('rpc("begavo_admin_dashboard")'), "Admin panel must verify owner access on the server");
assert.ok(html.includes("functions/v1/begavo-admin-portal"), "Private admin portal must load through its authenticated endpoint");

// Every local root-level page linked from the home screen must be present in the app bundle.
const bundleFiles = new Set(await readdir(webRoot));
for (const language of ["ar", "de", "en", "fi", "is", "pl", "uk"]) {
  assert.ok(bundleFiles.has(language), `The production ${language} language section must be included`);
}
for (const page of ["begagnade-bilar.html", "begagnade-motorcyklar.html", "begagnade-mopeder.html", "begagnade-prylar.html", "begagnade-verktyg.html", "begagnad-elektronik.html", "integritet.html", "villkor.html"]) {
  assert.ok(bundleFiles.has(page), `The production page ${page} must be included`);
}
const localReferences = [...html.matchAll(/(?:href|src)=["']([^"'#]+)["']/gi)]
  .map((match) => match[1])
  .filter((value) => !/^(?:[a-z]+:|\/\/|#)/i.test(value))
  .map((value) => decodeURIComponent(value.split(/[?#]/, 1)[0]))
  .filter((value) => value && value !== "./" && !value.startsWith("../"));

const missing = localReferences.filter((value) => {
  const clean = value.startsWith("/") ? value.slice(1) : value;
  return clean.includes("/") || !bundleFiles.has(clean);
});
assert.deepEqual([...new Set(missing)], [], "All linked local pages/assets must be included in the mobile bundle");

console.log("BEGAVO mobile and admin smoke checks passed.");
