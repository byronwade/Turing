import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  BREACHED_PASSWORDS,
  buildVaultHealth,
  buildVaultView,
  createVaultEntry,
  filterVaultEntries,
  generatePassword,
  passwordScore,
  vaultMatchesForDomain,
} from "./src/vault-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms: Number(ms.toFixed(3)) };
}

function cyclingRng() {
  let index = 0;
  return (max) => {
    const value = index % max;
    index += 1;
    return value;
  };
}

test("password scoring identifies short, patterned, and high-entropy passwords", () => {
  assert.equal(passwordScore(""), 0);
  assert.equal(passwordScore("wades123"), 0);
  assert.equal(passwordScore("Thorbis2024!"), 1);
  assert.equal(passwordScore("kR7#mve2Qp!Lz9"), 4);
  assert.equal(passwordScore("longer mixed 123 # value"), 4);
});

test("vault health separates breached, reused, and weak entries", () => {
  const entries = [
    { id: 1, site: "a.test", user: "a", pw: "wades123" },
    { id: 2, site: "b.test", user: "b", pw: "sharedStrong#123X" },
    { id: 3, site: "c.test", user: "c", pw: "sharedStrong#123X" },
    { id: 4, site: "d.test", user: "d", pw: "uniqueStrong#123X" },
  ];
  const health = buildVaultHealth(entries);
  assert.deepEqual(health.breached.map((entry) => entry.id), [1]);
  assert.deepEqual(health.reused.map((entry) => entry.id), [2, 3]);
  assert.ok(health.weak.some((entry) => entry.id === 1));
  assert.equal(BREACHED_PASSWORDS.wades123.includes("LinkedIn"), true);
});

test("vault filters and domain matching understand subdomains and URLs", () => {
  const entries = [
    { id: 1, site: "github.com", user: "byron", pw: "a" },
    { id: 2, site: "linear.app", user: "owner@example.com", pw: "b" },
  ];
  assert.deepEqual(filterVaultEntries(entries, "OWNER").map((entry) => entry.id), [2]);
  assert.deepEqual(vaultMatchesForDomain(entries, "https://docs.github.com/login").map((entry) => entry.id), [1]);
  assert.deepEqual(vaultMatchesForDomain(entries, "evilgithub.com").map((entry) => entry.id), []);
});

test("password generator respects length, enabled classes, and injected integer rng", () => {
  const generated = generatePassword(20, { rng: cyclingRng() });
  assert.equal(generated.length, 20);
  assert.match(generated, /[a-z]/);
  assert.match(generated, /[A-Z]/);
  assert.match(generated, /\d/);
  assert.match(generated, /[^A-Za-z0-9]/);

  const lowerOnly = generatePassword(12, { upper: false, number: false, symbol: false, rng: cyclingRng() });
  assert.equal(lowerOnly.length, 12);
  assert.match(lowerOnly, /^[a-z]+$/);
});

test("new vault entries are generated with sparse defaults and caller overrides", () => {
  const entry = createVaultEntry(99, { site: "example.com", user: "me@example.com", pw: "Custom#123456" });
  assert.equal(entry.id, 99);
  assert.equal(entry.site, "example.com");
  assert.equal(entry.used, "just now");
  assert.equal(entry.pw, "Custom#123456");
});

test("locked and unlocked vault views expose only safe derived rows", () => {
  const entries = [
    { id: 1, site: "github.com", user: "byron", pw: "Safe#123456789", passkey: true },
    { id: 2, site: "linear.app", user: "owner", pw: "wades123" },
  ];
  const locked = buildVaultView(entries, { query: "github", domain: "github.com", locked: true });
  assert.equal(locked.count, 2);
  assert.equal(locked.shown.length, 0);
  assert.equal(locked.matches.length, 0);

  const open = buildVaultView(entries, { query: "git", domain: "docs.github.com", locked: false });
  assert.deepEqual(open.shown.map((entry) => entry.id), [1]);
  assert.deepEqual(open.matches.map((entry) => entry.id), [1]);
  assert.equal(open.passkeys.length, 1);
  assert.equal(open.healthCounts.breached, 1);
});

test("large vault filtering and health stay bounded for future sync imports", () => {
  const entries = Array.from({ length: 25000 }, (_, index) => ({
    id: index,
    site: `site-${index}.example.com`,
    user: `owner-${index}@example.com`,
    pw: index % 97 === 0 ? "wades123" : `Unique#${index}Aa!Z9`,
    passkey: index % 11 === 0,
  }));
  const { value: view, ms } = measure("buildVaultView(25000 entries)", () => buildVaultView(entries, {
    query: "owner-2499",
    domain: "login.site-42.example.com",
  }), 75);
  assert.equal(view.shown.length, 11);
  assert.equal(view.matches.length, 1);
  assert.ok(view.healthCounts.breached > 200);
  return { ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const extra = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...extra,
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

if (failed.length) process.exit(1);
