import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import {
  PLATFORM_MACOS,
  PLATFORM_WINDOWS,
  SUPPORTED_PLATFORMS,
  detectHostPlatform,
  forcedWindowFrameState,
  isWindowMaximizedLike,
  runtimeWindowFrameState,
  windowCommandType,
  windowFrameState,
} from "./src/platform-chrome.js";
import { installEngineBridge } from "./src/engine-bridge.js";
import { installRuntimeMetrics } from "./src/runtime-metrics.js";
import { installShellApi } from "./src/shell-api.js";

const here = dirname(fileURLToPath(import.meta.url));
const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function createDomHarness(href = "file:///nova.html") {
  const listeners = new Map();
  const documentElement = { dataset: {} };
  const shellNode = {};
  return {
    window: {
      location: { href },
      __TURING_BOOT_T0__: performance.now() - 5,
      addEventListener(type, handler) {
        const next = listeners.get(type) || [];
        next.push(handler);
        listeners.set(type, next);
      },
      dispatchEvent(event) {
        for (const handler of listeners.get(event.type) || []) handler(event);
      },
    },
    document: {
      documentElement,
      querySelector(selector) {
        if (selector === ".stage.nova") return shellNode;
        return null;
      },
    },
  };
}

function withDom(harness, fn) {
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  try {
    globalThis.window = harness.window;
    globalThis.document = harness.document;
    return fn();
  } finally {
    globalThis.window = previousWindow;
    globalThis.document = previousDocument;
  }
}

test("platform detection supports forced Windows and macOS values", () => {
  assert.ok(SUPPORTED_PLATFORMS.has(PLATFORM_WINDOWS));
  assert.ok(SUPPORTED_PLATFORMS.has(PLATFORM_MACOS));
  assert.equal(detectHostPlatform({ href: "file:///nova.html?turing_platform=windows" }, {}), PLATFORM_WINDOWS);
  assert.equal(detectHostPlatform({ href: "file:///nova.html?turing_platform=macos" }, {}), PLATFORM_MACOS);
  assert.equal(detectHostPlatform({ href: "file:///nova.html?turing_platform=darwin" }, {}), PLATFORM_MACOS);
  assert.equal(detectHostPlatform({ href: "file:///nova.html?turing_platform=linux" }, { platform: "Win32" }), PLATFORM_WINDOWS);
  assert.equal(detectHostPlatform(null, { platform: "MacIntel" }), PLATFORM_MACOS);
});

test("window frame state detects maximized and rounded-window modes", () => {
  assert.equal(isWindowMaximizedLike({ outerWidth: 1920, outerHeight: 1080 }, { availWidth: 1920, availHeight: 1080 }), true);
  assert.equal(isWindowMaximizedLike({ outerWidth: 1917, outerHeight: 1080 }, { availWidth: 1920, availHeight: 1080 }), false);
  assert.equal(windowFrameState(true), "maximized");
  assert.equal(windowFrameState(false), "windowed");
  assert.equal(forcedWindowFrameState({ href: "file:///nova.html?turing_window_frame=maximized" }), "maximized");
  assert.equal(forcedWindowFrameState({ href: "file:///nova.html?turing_window_frame=rounded" }), "windowed");
  assert.equal(runtimeWindowFrameState(
    { href: "file:///nova.html?turing_window_frame=windowed" },
    { outerWidth: 1920, outerHeight: 1080 },
    { availWidth: 1920, availHeight: 1080 },
  ), "windowed");
  assert.equal(runtimeWindowFrameState(
    { href: "file:///nova.html" },
    { outerWidth: 1920, outerHeight: 1080 },
    { availWidth: 1920, availHeight: 1080 },
  ), "maximized");
  assert.equal(windowCommandType("toggle-maximize"), "window.toggle-maximize");
});

test("engine bridge accepts typed commands and rejects unsafe payloads", () => {
  const harness = createDomHarness("file:///nova.html?turing_engine_bridge=1");
  withDom(harness, () => {
    const logs = [];
    const previousConsole = globalThis.console;
    globalThis.console = { ...previousConsole, log: (line) => logs.push(line) };
    try {
      const { bridgeEnabled } = installEngineBridge();
      assert.equal(bridgeEnabled, true);
      assert.equal(window.__TURING_ENGINE__.dispatch({ version: 1, type: "window.minimize", payload: { source: "button" } }), true);
      assert.equal(window.__TURING_ENGINE__.dispatch({ version: 1, type: "window.drag", payload: {} }), false);
      const circular = {};
      circular.self = circular;
      assert.equal(window.__TURING_ENGINE__.dispatch({ version: 1, type: "navigation.navigate", payload: circular }), false);
      assert.equal(window.__TURING_ENGINE__.dispatch({ version: 1, type: "navigation.navigate", payload: { text: "x".repeat(70 * 1024) } }), false);
      const snapshot = window.__TURING_ENGINE__.snapshot();
      assert.equal(snapshot.lastCommand.type, "window.minimize");
      assert.equal(snapshot.rejectedCommands, 3);
      assert.ok(snapshot.supportedTypes.includes("navigation.reload"));
      assert.ok(snapshot.supportedTypes.includes("navigation.hard-reload"));
      assert.ok(snapshot.supportedTypes.includes("navigation.copy-curl"));
      assert.ok(snapshot.supportedTypes.includes("site.clear-data"));
      assert.ok(snapshot.supportedTypes.includes("tabs.private.create"));
      assert.ok(snapshot.supportedTypes.includes("capture.copy"));
      assert.ok(snapshot.supportedTypes.includes("capture.save"));
      assert.ok(snapshot.supportedTypes.includes("capture.annotate"));
      assert.ok(snapshot.supportedTypes.includes("data.reload"));
      assert.ok(snapshot.supportedTypes.includes("library.download.start"));
      assert.ok(snapshot.supportedTypes.includes("library.download.pause"));
      assert.ok(snapshot.supportedTypes.includes("library.download.resume"));
      assert.ok(snapshot.supportedTypes.includes("library.download.cancel"));
      assert.ok(snapshot.supportedTypes.includes("library.download.retry"));
      assert.ok(snapshot.supportedTypes.includes("library.download.remove"));
      assert.ok(snapshot.supportedTypes.includes("library.download.clear"));
      assert.ok(snapshot.supportedTypes.includes("library.download.show"));
      assert.ok(snapshot.supportedTypes.includes("devtools.close"));
      assert.ok(snapshot.supportedTypes.includes("devtools.console.evaluate"));
      assert.ok(snapshot.supportedTypes.includes("devtools.diagnostic.export"));
      assert.ok(snapshot.supportedTypes.includes("devtools.network.select"));
      assert.ok(snapshot.supportedTypes.includes("devtools.record"));
      assert.ok(snapshot.supportedTypes.includes("devtools.replay"));
      assert.ok(snapshot.supportedTypes.includes("devtools.resize"));
      assert.ok(snapshot.supportedTypes.includes("devtools.tab.select"));
      assert.ok(snapshot.supportedTypes.includes("focus.start"));
      assert.ok(snapshot.supportedTypes.includes("focus.stop"));
      assert.ok(snapshot.supportedTypes.includes("focus.complete"));
      assert.ok(snapshot.supportedTypes.includes("agent.permission.set"));
      assert.ok(snapshot.supportedTypes.includes("agent.approval.decide"));
      assert.ok(snapshot.supportedTypes.includes("agent.schedule.create"));
      assert.ok(snapshot.supportedTypes.includes("agent.schedule.toggle"));
      assert.ok(snapshot.supportedTypes.includes("agent.schedule.run"));
      assert.ok(snapshot.supportedTypes.includes("agent.watch.remove"));
      assert.ok(snapshot.supportedTypes.includes("agent.connection.toggle"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.dry-run"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.run"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.stop"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.scope.toggle"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.confirm"));
      assert.ok(snapshot.supportedTypes.includes("agent.mode.deny"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.start"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.batch-start"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.finish"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.fail"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.suspend"));
      assert.ok(snapshot.supportedTypes.includes("browser.load.resume"));
      assert.ok(snapshot.supportedTypes.includes("browser.surface.attach"));
      assert.ok(snapshot.supportedTypes.includes("browser.surface.detach"));
      assert.ok(snapshot.supportedTypes.includes("extension.toggle"));
      assert.ok(snapshot.supportedTypes.includes("extension.install"));
      assert.ok(snapshot.supportedTypes.includes("extension.remove"));
      assert.ok(snapshot.supportedTypes.includes("extension.store.open"));
      assert.ok(snapshot.supportedTypes.includes("resources.freeze-idle"));
      assert.ok(snapshot.supportedTypes.includes("resources.freeze.toggle"));
      assert.ok(snapshot.supportedTypes.includes("resources.owner.select"));
      assert.ok(snapshot.supportedTypes.includes("tabs.bulk-create"));
      assert.ok(logs.some((line) => line.startsWith("TURING_ENGINE_COMMAND\t1\twindow.minimize\t")));
      assert.equal(harness.document.documentElement.dataset.turingLastCommand, "window.minimize");
    } finally {
      globalThis.console = previousConsole;
    }
  });
});

test("engine bridge caps command history and captures keyboard commands", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installEngineBridge();
    for (let i = 0; i < 140; i += 1) {
      assert.equal(window.__TURING_ENGINE__.dispatch({ version: 1, type: "tabs.activate", payload: { id: i } }), true);
    }
    harness.window.dispatchEvent({
      type: "keydown",
      key: "r",
      code: "KeyR",
      ctrlKey: true,
      metaKey: false,
      shiftKey: false,
      altKey: false,
    });
    const snapshot = window.__TURING_ENGINE__.snapshot();
    assert.equal(snapshot.commands.length, 128);
    assert.equal(snapshot.lastCommand.type, "ui.keyboard");
    // The typed character must never appear in an engine record: these records
    // are written to stdout and sent to the host endpoint, so reporting `key`
    // turned the shell into a keylogger. `code` (physical key) is what shortcut
    // observability needs and is retained.
    assert.deepEqual(snapshot.lastCommand.payload, {
      key: null,
      code: "KeyR",
      ctrl: true,
      meta: false,
      shift: false,
      alt: false,
    });
  });
});

test("shell API exposes stable high-level commands over the engine bridge", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    installEngineBridge();
    const api = installShellApi();
    assert.equal(api.version, 1);
    assert.equal(Object.isFrozen(api), true);
    assert.equal(Object.isFrozen(api.data), true);
    assert.equal(api.navigation.navigate("example.com", { id: 7, url: "example.com" }), true);
    assert.equal(api.navigation.back(7), true);
    assert.equal(api.navigation.forward(7), true);
    assert.equal(api.navigation.reload(7, "example.com"), true);
    assert.equal(api.navigation.hardReload(7, "example.com"), true);
    assert.equal(api.tabs.create(8, "servo.org"), true);
    assert.equal(api.tabs.createPrivate(9, "nova://private"), true);
    assert.equal(api.tabs.activate(8, "servo.org"), true);
    assert.equal(api.tabs.close(8, "servo.org"), true);
    assert.equal(api.tabs.duplicate(8), true);
    assert.equal(api.tabs.reopenClosed(0), true);
    assert.equal(api.browser.loadStart(8, { origin: "servo.org", mode: "simulated", actual_network: false }), true);
    assert.equal(api.browser.loadFinish(8, { duration_ms: 120 }), true);
    assert.equal(api.browser.loadFail(8, { error_code: "net-timeout" }), true);
    assert.equal(api.browser.suspend(8, { reason: "background-budget" }), true);
    assert.equal(api.browser.resume(8, { reason: "activate" }), true);
    assert.equal(api.browser.attachSurface(8, { href: "https://servo.org/", origin: "servo.org", mode: "native-required", actual_network: true }), true);
    assert.equal(api.browser.detachSurface(8, { href: "https://servo.org/", origin: "servo.org", reason: "tab-switch" }), true);
    assert.equal(api.navigation.copyCurl(8, "servo.org", 'curl.exe -L "https://servo.org"'), true);
    assert.equal(api.view.open("settings", { section: "developer" }), true);
    assert.equal(api.view.toggleSidebar("right"), true);
    assert.equal(api.view.toggleReader(8), true);
    assert.equal(api.view.toggleSplit(8), true);
    assert.equal(api.settings.toggle("devmode", true), true);
    assert.equal(api.site.clearData("servo.org", { cleared: { zoom: true } }), true);
    assert.equal(api.capture.copy({ mode: "visible", domain: "servo.org", width: 1440, height: 780 }), true);
    assert.equal(api.capture.save({ mode: "full", domain: "servo.org", width: 1440, height: 4200 }), true);
    assert.equal(api.capture.annotate({ mode: "region", domain: "servo.org", region_required: true }), true);
    assert.equal(api.library.downloads.start({ id: "dl-1", name: "file.zip", origin: "example.com" }), true);
    assert.equal(api.library.downloads.pause("dl-1"), true);
    assert.equal(api.library.downloads.resume("dl-1"), true);
    assert.equal(api.library.downloads.cancel("dl-1"), true);
    assert.equal(api.library.downloads.retry("dl-1"), true);
    assert.equal(api.library.downloads.remove("dl-1"), true);
    assert.equal(api.library.downloads.show("dl-1"), true);
    assert.equal(api.library.downloads.clear(), true);
    assert.equal(api.focus.start({ minutes: 25, goal: "Test", left_seconds: 1500 }), true);
    assert.equal(api.focus.stop({ minutes: 25, left_seconds: 900 }), true);
    assert.equal(api.focus.complete({ minutes: 25, left_seconds: 0 }), true);
    assert.equal(api.devtools.selectTab("network"), true);
    assert.equal(api.devtools.evaluate("document.cookie", { tab: "console" }), true);
    assert.equal(api.devtools.selectNetwork(4, { tab: "network" }), true);
    assert.equal(api.devtools.resize(true, { tab: "network" }), true);
    assert.equal(api.devtools.record({ tab: "causal" }), true);
    assert.equal(api.devtools.replay({ tab: "causal" }), true);
    assert.equal(api.devtools.exportDiagnostic({ schema_version: 1, privacy: { raw_payloads: false } }, { tab: "causal" }), true);
    assert.equal(api.devtools.close({ tab: "console" }), true);
    assert.equal(api.agent.setPermission("fill", "ask", { previous_level: "allow" }), true);
    assert.equal(api.agent.decideApproval(12, "approved", { capability: "post", site: "github.com" }), true);
    assert.equal(api.agent.createSchedule({ id: 13, name: "Morning triage", when: "Daily - 9:00" }), true);
    assert.equal(api.agent.toggleSchedule(13, false, { name: "Morning triage" }), true);
    assert.equal(api.agent.runSchedule(13, { name: "Morning triage" }), true);
    assert.equal(api.agent.removeWatch(14, { url: "example.com", label: "Example" }), true);
    assert.equal(api.agent.toggleConnection(15, true, { name: "GitHub", scopes: ["read repos"] }), true);
    assert.equal(api.agent.mode.dryRun({ task_length: 82, scope_count: 1, step_count: 4 }), true);
    assert.equal(api.agent.mode.run({ scope_count: 1, step_count: 4 }), true);
    assert.equal(api.agent.mode.toggleScope("mercury.com", { scope_count: 1 }), true);
    assert.equal(api.agent.mode.confirm(3, { decision: "allowed" }), true);
    assert.equal(api.agent.mode.deny(3, { decision: "denied" }), true);
    assert.equal(api.agent.mode.stop({ reason: "stopped" }), true);
    assert.equal(api.extensions.toggle("reader-mode-plus", true, { permissions: "On click" }), true);
    assert.equal(api.extensions.install({ id: "local-extension", name: "Local extension", source: "local" }), true);
    assert.equal(api.extensions.remove("local-extension", { name: "Local extension" }), true);
    assert.equal(api.extensions.openStore("privacy"), true);
    assert.equal(api.resources.freezeIdle({ total_memory_mb: 1320, owners: 8 }), true);
    assert.equal(api.resources.selectOwner("work-mercury", { index: 1, owner: "Work - mercury.com" }), true);
    assert.equal(api.resources.toggleFreeze("work-mercury", { state: "frozen", changed: true }), true);
    assert.equal(api.data.snapshot(), null);
    assert.equal(api.window.minimize(), true);
    assert.equal(api.window.toggleMaximize(), true);
    assert.equal(api.window.close(), true);
    assert.equal(api.dispatch("window.drag", {}), false);
    const snapshot = api.snapshot();
    assert.equal(snapshot.version, 1);
    assert.equal(snapshot.engine.lastCommand.type, "window.close");
    assert.ok(snapshot.engine.commands.some((command) => command.type === "navigation.navigate"));
    assert.equal(window.__TURING_SHELL_API__, api);
  });
});

test("runtime metrics and observability expose safe host snapshots", () => {
  const harness = createDomHarness();
  withDom(harness, () => {
    const runtime = installRuntimeMetrics({
      sourceSha256: "A".repeat(64),
      tokensSha256: "A".repeat(64),
    });
    runtime.markShellReady({ tabCount: 240, visibleTabCount: 20 });
    const firstReadyMs = runtime.shellReadyMs;
    runtime.markShellReady({ tabCount: 1, visibleTabCount: 1 });
    runtime.markFullShellReady();
    window.__TURING_OBSERVABILITY__.recordDataReload({
      updated: "2026-07-22T00:00:00Z",
      developer: { test_results: { summary: { total: 6, passed: 6, failed: 0 } } },
    });
    const snapshot = window.__TURING_OBSERVABILITY__.snapshot();
    assert.equal(snapshot.runtime.mounted, true);
    assert.equal(snapshot.runtime.shellReadyMs, firstReadyMs);
    assert.equal(snapshot.runtime.tabCount, 1);
    assert.equal(snapshot.runtime.visibleTabCount, 1);
    assert.equal(snapshot.runtime.dataReloadStatus, "ok");
    assert.deepEqual(snapshot.runtime.testSummary, { total: 6, passed: 6, failed: 0 });
    assert.equal(harness.document.documentElement.dataset.turingFullShellReady, "1");
  });
});

test("boot shell and native proof block blank first-paint content flashes", () => {
  const html = readFileSync(resolve(here, "src/index.html"), "utf8");
  const nativeProof = readFileSync(resolve(here, "prove-native-host-load.mjs"), "utf8");
  const nativeHost = readFileSync(resolve(here, "../turing-nova/src/main.rs"), "utf8");
  assert.ok(html.includes(".stage.nova.boot .view::before"), "boot content surface should have a styled placeholder before the real page paints");
  assert.ok(html.includes("#fbfbfc"), "boot content surface should avoid a black first-paint background");
  // Anti-FOUC: the boot skeleton must paint in the same theme the shell mounts
  // with, or it flashes dark<->light on every load (regression fixed 2026-07-23).
  assert.ok(html.includes("data-boot-theme"), "boot must resolve a theme before first paint to avoid a theme flash");
  assert.ok(html.includes("turing.nova.profileSession.v1"), "boot theme must mirror the persisted profile session the shell reads");
  assert.ok(html.includes("--boot-bg: #fbfbfc"), "boot default theme must be light to match the shell default background");
  assert.ok(html.includes("--boot-bg: #0a0a0a"), "dark boot theme must match the real dark shell background");
  assert.ok(nativeHost.includes("SURFACE_FIRST_SHOW_DELAY_MS"), "native host should delay first content show long enough to avoid raw surface flash");
  assert.ok(nativeHost.includes("Start-Sleep -Milliseconds $firstShowDelayMs"), "native attach script should settle inline (not in a Start-Job that dies with the script) before showing the child surface");
  assert.ok(nativeProof.includes("assertStyledEarlyContent"), "native proof should fail on blank early content");
  assert.ok(nativeProof.includes("contentDarkShare > 0.98"), "native proof should reject black early content flashes");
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
