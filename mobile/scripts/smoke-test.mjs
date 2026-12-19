import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const html = await readFile(new URL("../www/index.html", import.meta.url), "utf8");
const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));

assert.equal(config.appId, "se.begavo.app");
assert.equal(config.appName, "BEGAVO");
assert.equal(config.webDir, "www");
assert.match(html, /<meta name="viewport"/i, "Mobile viewport metadata must exist");
assert.match(html, /@supabase\/supabase-js/i, "The existing Supabase client must remain available");
assert.match(html, /adForm|Skapa annons/i, "The existing ad creation experience must be included");
assert.match(html, /Mina annonser|member/i, "The existing account/listings experience must be included");

console.log("BEGAVO mobile smoke checks passed.");
