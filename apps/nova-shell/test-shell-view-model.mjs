import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_AGENT_SECTION,
  DEFAULT_SETTINGS_SECTION,
  DEFAULT_SHELL_VIEW,
  applyShellViewState,
  commandPaletteShellDestination,
  normalizeAgentSection,
  normalizeSettingsSection,
  normalizeShellView,
  parseShellViewDestination,
} from "./src/shell-view-model.js";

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

test("view and section normalization rejects unknown shell state", () => {
  assert.equal(normalizeShellView("settings"), "settings");
  assert.equal(normalizeShellView("javascript:alert(1)"), DEFAULT_SHELL_VIEW);
  assert.equal(normalizeSettingsSection("developer"), "developer");
  assert.equal(normalizeSettingsSection("shell-exec"), DEFAULT_SETTINGS_SECTION);
  assert.equal(normalizeAgentSection("schedules"), "schedules");
  assert.equal(normalizeAgentSection("root"), DEFAULT_AGENT_SECTION);
});

test("command palette destinations parse shell routes without running arbitrary commands", () => {
  assert.deepEqual(parseShellViewDestination("settings:performance"), {
    kind: "shell-view",
    view: "settings",
    section: "performance",
  });
  assert.deepEqual(parseShellViewDestination("agents:connections"), {
    kind: "shell-view",
    view: "agents",
    section: "connections",
  });
  assert.deepEqual(parseShellViewDestination("history"), {
    kind: "shell-view",
    view: "history",
    section: null,
  });
  assert.deepEqual(parseShellViewDestination("dock:network"), {
    kind: "external-command",
    destination: "dock:network",
  });
});

test("shell view transitions emit typed host commands and close transient UI state", () => {
  const next = applyShellViewState(
    { view: "newtab", settingsSection: "privacy", agentSection: "activity" },
    "settings",
    "developer",
  );
  assert.equal(next.view, "settings");
  assert.equal(next.settingsSection, "developer");
  assert.equal(next.agentSection, "activity");
  assert.equal(next.pop, null);
  assert.equal(next.commandOpen, false);
  assert.deepEqual(next.command, {
    type: "shell.view.open",
    payload: { view: "settings", section: "developer" },
  });
  assert.equal(next.changed, true);
});

test("agent shell transitions keep settings state separate", () => {
  const next = applyShellViewState(
    { view: "settings", settingsSection: "developer", agentSection: "activity" },
    "agents",
    "watches",
  );
  assert.equal(next.view, "agents");
  assert.equal(next.settingsSection, "developer");
  assert.equal(next.agentSection, "watches");
});

test("large command destination parsing stays bounded for command palette stress", () => {
  const inputs = [
    "settings:developer",
    "settings:performance",
    "agents:schedules",
    "agents:watches",
    "history",
    "downloads",
    "dock:network",
    "go:example.com",
  ];
  const { value, ms } = measure("commandPaletteShellDestination(100000)", () => {
    let shellViews = 0;
    for (let index = 0; index < 100000; index += 1) {
      const parsed = commandPaletteShellDestination(inputs[index % inputs.length]);
      if (parsed.kind === "shell-view") shellViews += 1;
    }
    return shellViews;
  }, 80);
  assert.equal(value, 75000);
  return { ms };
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
