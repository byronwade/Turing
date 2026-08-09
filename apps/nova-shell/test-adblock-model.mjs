import assert from "node:assert/strict";
import { parseNovaUrl } from "./src/url-model.js";
import { performance } from "node:perf_hooks";
import {
  classifyAdblockRequest,
  cosmeticSelectorsForAdblock,
  filterAdblockRequests,
  normalizeAdblockLevel,
  resolveAdblockDecision,
} from "./src/adblock-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  test("the adblock host tokenizer agrees with the canonical URL parser", () => {
  // parseHttpParts is a deliberate perf-critical duplicate of the host rules in
  // url-model.js. If the two ever disagree, the shield is filtering a different
  // host than the rest of the shell attributes the page to.
  const cases = [
    "https://doubleclick.net/x",
    "https://a@doubleclick.net/x",
    "https://user:pw@sub.doubleclick.net/x",
    "https://DoubleClick.NET/x",
    "https://doubleclick.net./x",
    "https://doubleclick.net:8443/x",
    "http://tracker.example.com/pixel",
  ];
  for (const url of cases) {
    const viaModel = parseNovaUrl(url).host;
    const viaShield = classifyAdblockRequest(url).host;
    assert.equal(viaShield, viaModel, `host mismatch for ${url}`);
  }
});

const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms: Number(ms.toFixed(3)) };
}

test("adblock levels normalize conservatively", () => {
  assert.equal(normalizeAdblockLevel("strict"), "strict");
  assert.equal(normalizeAdblockLevel("off"), "off");
  assert.equal(normalizeAdblockLevel("unknown"), "standard");
});

test("standard mode blocks ads, analytics, and trackers before load", () => {
  const ads = resolveAdblockDecision("https://securepubads.g.doubleclick.net/pagead/ads?slot=hero", { siteLevel: "standard" });
  assert.equal(ads.action, "block");
  assert.equal(ads.category, "ads");

  const analytics = resolveAdblockDecision("https://www.googletagmanager.com/gtm.js?id=GTM-TEST", { siteLevel: "standard" });
  assert.equal(analytics.action, "block");
  assert.equal(analytics.category, "analytics");

  const tracker = resolveAdblockDecision("https://tracker.example.com/pixel.gif", { siteLevel: "standard" });
  assert.equal(tracker.action, "block");
  assert.equal(tracker.category, "tracker");
});

test("global and per-site off states allow matching requests", () => {
  assert.equal(resolveAdblockDecision("https://doubleclick.net/pagead/ad.js", { enabled: false }).action, "allow");
  assert.equal(resolveAdblockDecision("https://doubleclick.net/pagead/ad.js", { siteLevel: "off" }).action, "allow");
});

test("strict mode blocks annoyance classes while standard keeps compatibility", () => {
  const url = "https://cdn.example.com/chat-widget/bootstrap.js";
  assert.equal(resolveAdblockDecision(url, { siteLevel: "standard" }).action, "allow");
  const strict = resolveAdblockDecision(url, { siteLevel: "strict" });
  assert.equal(strict.action, "block");
  assert.equal(strict.category, "annoyance");
});

test("normal first-party pages are allowed", () => {
  const page = resolveAdblockDecision("https://example.com/docs", {
    firstPartyOrigin: "https://example.com",
    siteLevel: "strict",
  });
  assert.equal(page.action, "allow");
  assert.equal(page.matched, false);
});

test("request filtering returns bounded summaries without mutating allowed rows", () => {
  const requests = [
    { url: "https://example.com/app.js", type: "script" },
    { url: "https://www.google-analytics.com/collect?v=2", type: "beacon" },
    { url: "https://ads.example.net/banner.js", type: "script" },
    { url: "https://cdn.example.com/style.css", type: "style" },
  ];
  const result = filterAdblockRequests(requests, { siteLevel: "standard" });
  assert.equal(result.summary.scanned, 4);
  assert.equal(result.summary.blocked, 2);
  assert.equal(result.summary.allowed, 2);
  assert.equal(result.allowed[0], requests[0]);
  assert.deepEqual(Object.keys(result.summary.categories).sort(), ["ads", "analytics"]);
});

test("cosmetic selectors respect global and site Shield switches", () => {
  assert.ok(cosmeticSelectorsForAdblock({ siteLevel: "standard" }).length > 0);
  assert.equal(cosmeticSelectorsForAdblock({ enabled: false }).length, 0);
  assert.equal(cosmeticSelectorsForAdblock({ siteLevel: "off" }).length, 0);
  assert.equal(cosmeticSelectorsForAdblock({ maxSelectors: 2 }).length, 2);
});

test("large adblock request lists stay under frame budget", () => {
  const requests = Array.from({ length: 25000 }, (_, index) => ({
    url: index % 5 === 0
      ? `https://ad.doubleclick.net/pagead/${index}.js`
      : `https://assets.example.com/app/${index}.js`,
    type: "script",
  }));
  const { value, ms } = measure("filterAdblockRequests(25000)", () => filterAdblockRequests(requests, { siteLevel: "standard" }), 80);
  assert.equal(value.summary.scanned, 25000);
  assert.equal(value.summary.blocked, 5000);
  assert.equal(value.summary.allowed, 20000);
  return { filter_ms: ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const detail = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...detail,
    });
  } catch (error) {
    results.push({
      name: item.name,
      status: "failed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      error: error.stack || error.message || String(error),
    });
  }
}

const failed = results.filter((result) => result.status === "failed");
console.log(JSON.stringify({
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  duration_ms: Number((performance.now() - started).toFixed(3)),
  results,
}, null, 2));

if (failed.length > 0) process.exit(1);
