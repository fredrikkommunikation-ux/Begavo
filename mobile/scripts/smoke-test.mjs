import { access, readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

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
assert.ok(html.includes('id="requestAccountDeletion"'), "Signed-in users must be able to request account deletion");
assert.ok(html.includes('from("begavo_privacy_requests").insert'), "Account deletion requests must be recorded in the privacy request queue");

// The mobile build must carry BEGAVO's existing owner/admin entry points.
assert.ok(html.includes('id="adminToolsButton"'), "Admin tools entry point must be included");
assert.ok(html.includes('id="accountingButton"'), "Economy/admin entry point must be included");
assert.ok(html.includes('id="clickAnalyticsButton"'), "Admin click analytics entry point must be included");

// Admin visibility and access must use trusted app_metadata and server-side owner verification.
assert.ok(html.includes('session.user.app_metadata?.role !== "admin"'), "Admin panel must reject sessions without trusted admin role");
assert.ok(html.includes('rpc("begavo_admin_dashboard")'), "Admin panel must verify owner access on the server");
assert.ok(html.includes("functions/v1/begavo-admin-portal"), "Private admin portal must load through its authenticated endpoint");

// Every local root-level page linked from the home screen must be present in the app bundle.
const bundleFiles = new Set(await readdir(webRoot));
for (const language of ["ar", "de", "en", "fi", "is", "pl", "uk"]) {
  assert.ok(bundleFiles.has(language), `The production ${language} language section must be included`);
}
for (const page of ["begagnade-bilar.html", "begagnade-motorcyklar.html", "begagnade-mopeder.html", "begagnade-prylar.html", "begagnade-verktyg.html", "begagnad-elektronik.html", "integritet.html", "radera-konto.html", "villkor.html"]) {
  assert.ok(bundleFiles.has(page), `The production page ${page} must be included`);
}
const localReferences = [...html.matchAll(/(?:href|src)=["']([^"'#]+)["']/gi)]
  .map((match) => match[1])
  .filter((value) => !/^(?:[a-z]+:|\/\/|#)/i.test(value))
  .map((value) => decodeURIComponent(value.split(/[?#]/, 1)[0]))
  .filter((value) => value && value !== "./" && !value.startsWith("../"));

const missing = [];
for (const value of localReferences) {
  const clean = value.startsWith("/") ? value.slice(1) : value;
  try {
    await access(new URL(clean, webRoot));
  } catch {
    missing.push(value);
  }
}
assert.deepEqual([...new Set(missing)], [], "All linked local pages/assets must be included in the mobile bundle");


const listingRoot = new URL("../store-listing/", import.meta.url);
const swedishListing = await readFile(new URL("sv-SE.md", listingRoot), "utf8");
const englishListing = await readFile(new URL("en-US.md", listingRoot), "utf8");
const playIcon = await readFile(new URL("begavo-play-icon-master.svg", listingRoot), "utf8");
const shortDescription = swedishListing.match(/\*\*Short description[^\n]*:\*\*\r?\n([^\r\n]+)/)?.[1]?.trim();
assert.ok(shortDescription, "Google Play short description must exist");
assert.ok(shortDescription.length <= 80, "Google Play short description must be 80 characters or fewer");
assert.match(swedishListing, /begagnade fordon/i, "Swedish store listing must describe used vehicles");
assert.match(swedishListing, /begagnade fordon och prylar/i, "Swedish store listing must describe second-hand vehicles and goods");
assert.match(englishListing, /used vehicles/i, "English store listing must describe used vehicles");
assert.match(englishListing, /everyday items/i, "English store listing must describe goods");
assert.match(playIcon, /<svg[^>]+width="1024"[^>]+height="1024"/, "Square BEGAVO app icon master must exist");
assert.match(playIcon, /<title>BEGAVO/, "Play Store icon must identify the authentic BEGAVO artwork");
assert.match(playIcon, /<tspan fill="url\(#gold\)">BEGA<\/tspan><tspan fill="url\(#silver\)">VO<\/tspan>/, "App icon must visibly contain the gold and silver BEGAVO wordmark");
const playPng = await readFile(new URL("begavo-play-icon.png", listingRoot));
const playPngMetadata = await sharp(playPng).metadata();
assert.equal(playPngMetadata.format, "png", "Google Play listing icon must be PNG");
assert.equal(playPngMetadata.width, 512, "Google Play listing icon must be 512px wide");
assert.equal(playPngMetadata.height, 512, "Google Play listing icon must be 512px tall");

console.log("BEGAVO mobile, admin and store-listing smoke checks passed.");
