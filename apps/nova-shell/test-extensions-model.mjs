import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_EXTENSIONS,
  buildExtensionInstallCommand,
  buildExtensionRemoveCommand,
  buildExtensionStoreCommand,
  buildExtensionToggleCommand,
  buildExtensionsView,
  createExtensionState,
  removeExtensionState,
  toggleExtensionState,
} from "./src/extensions-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("default extension view summarizes enabled and built-in rows", () => {
  const view = buildExtensionsView(DEFAULT_EXTENSIONS);
  assert.equal(view.summary.total, 7);
  assert.equal(view.summary.enabled, 5);
  assert.equal(view.summary.builtIn, 1);
  assert.equal(view.headline, "5 of 7 enabled");
  assert.ok(view.summary.totalSizeMb > 0);
});

test("extension filtering searches metadata without mutating source rows", () => {
  const view = buildExtensionsView(DEFAULT_EXTENSIONS, { query: "localhost" });
  assert.equal(view.rows.length, 1);
  assert.equal(view.rows[0].id, "react-devtools");
  assert.equal(DEFAULT_EXTENSIONS.length, 7);
});

test("extension toggles preserve unknown ids and emit host payloads", () => {
  const toggled = toggleExtensionState(DEFAULT_EXTENSIONS, "reader-mode-plus");
  assert.equal(toggled.changed, true);
  assert.equal(toggled.extensions.find((item) => item.id === "reader-mode-plus").enabled, true);
  assert.equal(toggleExtensionState(DEFAULT_EXTENSIONS, "missing").extensions, DEFAULT_EXTENSIONS);
  assert.deepEqual(buildExtensionToggleCommand(DEFAULT_EXTENSIONS[3], true), {
    commandType: "extension.toggle",
    payload: {
      id: "reader-mode-plus",
      name: "Reader Mode+",
      enabled: true,
      built_in: false,
      permissions: "On click",
    },
  });
});

test("built-in extensions cannot be removed", () => {
  const builtIn = removeExtensionState(DEFAULT_EXTENSIONS, "nova-shield");
  assert.equal(builtIn.changed, false);
  assert.equal(builtIn.reason, "built-in");
  const removed = removeExtensionState(DEFAULT_EXTENSIONS, "colorpeek");
  assert.equal(removed.changed, true);
  assert.equal(removed.extensions.some((item) => item.id === "colorpeek"), false);
  assert.deepEqual(buildExtensionRemoveCommand(DEFAULT_EXTENSIONS[2]), {
    commandType: "extension.remove",
    payload: { id: "colorpeek", name: "ColorPeek", built_in: false },
  });
});

test("extension creation normalizes sparse input and dedupes by id", () => {
  const created = createExtensionState(DEFAULT_EXTENSIONS, {
    id: "reader-mode-plus",
    name: "Reader Replacement",
    enabled: true,
    sizeMb: "3.2",
  });
  assert.equal(created.extensions.length, DEFAULT_EXTENSIONS.length);
  assert.equal(created.extensions[0].id, "reader-mode-plus");
  assert.equal(created.extensions[0].name, "Reader Replacement");
  assert.equal(created.extensions[0].by, "Local developer");
  assert.deepEqual(buildExtensionInstallCommand({ ...created.extension, source: "store" }), {
    commandType: "extension.install",
    payload: {
      id: "reader-mode-plus",
      name: "Reader Replacement",
      source: "store",
      enabled: true,
      permissions: "On click",
    },
  });
});

test("extension store command keeps query bounded metadata only", () => {
  assert.deepEqual(buildExtensionStoreCommand(" privacy "), {
    commandType: "extension.store.open",
    payload: { query: "privacy" },
  });
});

test("large extension catalogs stay bounded", () => {
  const extensions = Array.from({ length: 10000 }, (_, index) => ({
    id: `ext-${index}`,
    icon: "blocks",
    name: `Extension ${index}`,
    by: index % 2 === 0 ? "Local" : "Store",
    description: index % 100 === 0 ? "privacy helper" : "general helper",
    enabled: index % 3 === 0,
    permissions: index % 5 === 0 ? "All sites" : "On click",
    builtIn: index === 0,
    version: "1.0.0",
    sizeMb: 1,
  }));
  const started = performance.now();
  const view = buildExtensionsView(extensions, { query: "privacy" });
  const toggled = toggleExtensionState(extensions, "ext-7777");
  const removed = removeExtensionState(extensions, "ext-7777");
  const elapsed = performance.now() - started;
  assert.equal(view.rows.length, 100);
  assert.equal(toggled.extensions[7777].enabled, true);
  assert.equal(removed.extensions.length, 9999);
  assert.ok(elapsed < 35, `large extension catalog pass took ${elapsed.toFixed(3)}ms`);
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    item.fn();
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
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
