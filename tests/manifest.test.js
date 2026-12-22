import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const readJson = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const chrome = readJson("../manifest.chrome.json");
const firefox = readJson("../manifest.firefox.json");
const pkg = readJson("../package.json");

test("manifests share version, popup, and railway-only access", () => {
  assert.equal(chrome.version, firefox.version);
  assert.equal(chrome.version, pkg.version);
  for (const manifest of [chrome, firefox]) {
    assert.equal(manifest.action.default_popup, "src/popup.html");
    assert.deepEqual(manifest.content_scripts[0].matches,
      ["https://eticket.railway.gov.bd/*"]);
    assert.deepEqual(manifest.permissions, ["storage"]);
    assert.ok(!JSON.stringify(manifest).includes("<all_urls>"));
  }
  assert.ok(existsSync(new URL("../src/popup.html", import.meta.url)));
  assert.ok(existsSync(new URL("../src/popup.js", import.meta.url)));
});

test("Firefox manifest declares Android and no data collection", () => {
  assert.ok(firefox.browser_specific_settings.gecko_android);
  assert.deepEqual(
    firefox.browser_specific_settings.gecko.data_collection_permissions,
    { required: ["none"] });
});

test("popup is desktop-sized but responsive and hidden controls stay hidden", () => {
  const html = readFileSync(new URL("../src/popup.html", import.meta.url), "utf8");
  assert.ok(html.includes("width:380px;min-width:380px")); assert.ok(html.includes("html.mobile"));
  assert.ok(html.includes("[hidden]{display:none!important}"));
  assert.ok(html.includes('href="https://github.com/thisisazmain"'));
});

test("train scraping accepts temporary five-digit train codes", async () => {
  const content = readFileSync(new URL("../src/content.js", import.meta.url), "utf8");
  assert.match(content, /\\d\{2,6\}/);
});

test("protective countdown continues through final seconds", () => {
  const bg = readFileSync(new URL("../src/background.js", import.meta.url), "utf8");
  assert.match(bg, /announcedPause/);
  assert.doesNotMatch(bg, /if \(wait > 10000\) signal\?\.onWait/);
});
