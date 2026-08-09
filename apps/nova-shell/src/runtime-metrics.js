import { loopbackEngineEndpoint } from "./engine-bridge.js";

const RUNTIME_READY_PREFIX = "TURING_RUNTIME_READY";
const MAX_OBSERVABILITY_EVENTS = 256;
const MAX_FEATURE_TIMINGS = 128;

function boundedText(value, max = 80) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function installRuntimeMetrics({ sourceSha256, tokensSha256 }) {
  const bootStartMs = typeof window.__TURING_BOOT_T0__ === "number"
    ? window.__TURING_BOOT_T0__
    : performance.now();
  const commandEvents = [];
  const commandCounts = new Map();
  const featureTimings = [];

  function pushBounded(list, item, max) {
    list.push(item);
    if (list.length > max) list.shift();
  }

  function commandSummary() {
    return {
      total: [...commandCounts.values()].reduce((sum, count) => sum + count, 0),
      uniqueTypes: commandCounts.size,
      lastType: commandEvents[commandEvents.length - 1]?.type || null,
      counts: Object.fromEntries([...commandCounts.entries()].sort(([left], [right]) => left.localeCompare(right))),
      recent: commandEvents.slice(-32),
    };
  }

  // The host can inspect this immutable composition identity without reaching
  // into component state or treating the development renderer as release UI.
  window.__TURING_RUNTIME__ = {
    version: 1,
    authoring: "canonical-nova-jsx",
    sourceSha256,
    tokensSha256,
    viewportOwner: ".stage.nova",
    renderer: "preact-compat-on-servo-development",
    bootStartMs,
    shellReadyAtMs: null,
    shellReadyMs: null,
    tabCount: 0,
    visibleTabCount: 0,
    fullShellReadyAtMs: null,
    fullShellReadyMs: null,
    dataReloadStatus: "pending",
    dataReloadAtMs: null,
    dataUpdated: null,
    lastDataError: null,
    testSummary: null,
    markShellReady(metrics = {}) {
      const tabCount = Number(metrics.tabCount || 0);
      const visibleTabCount = Number(metrics.visibleTabCount || 0);
      if (Number.isFinite(tabCount)) this.tabCount = tabCount;
      if (Number.isFinite(visibleTabCount)) this.visibleTabCount = visibleTabCount;
      if (this.shellReadyMs != null) return;
      const now = performance.now();
      this.shellReadyAtMs = Number(now.toFixed(2));
      this.shellReadyMs = Number((now - this.bootStartMs).toFixed(2));
      document.documentElement.dataset.turingShellReadyMs = String(this.shellReadyMs);
    },
    markFullShellReady() {
      if (this.fullShellReadyMs != null) return;
      const now = performance.now();
      this.fullShellReadyAtMs = Number(now.toFixed(2));
      this.fullShellReadyMs = Number((now - this.bootStartMs).toFixed(2));
      document.documentElement.dataset.turingFullShellReady = "1";
    },
    snapshot() {
      return {
        version: this.version,
        authoring: this.authoring,
        sourceSha256: this.sourceSha256,
        tokensSha256: this.tokensSha256,
        viewportOwner: this.viewportOwner,
        renderer: this.renderer,
        mounted: Boolean(document.querySelector(this.viewportOwner)),
        bootStartMs: this.bootStartMs,
        shellReadyAtMs: this.shellReadyAtMs,
        shellReadyMs: this.shellReadyMs,
        fullShellReadyAtMs: this.fullShellReadyAtMs,
        fullShellReadyMs: this.fullShellReadyMs,
        dataReloadStatus: this.dataReloadStatus,
        dataReloadAtMs: this.dataReloadAtMs,
        dataUpdated: this.dataUpdated,
        lastDataError: this.lastDataError,
        testSummary: this.testSummary,
        tabCount: this.tabCount,
        visibleTabCount: this.visibleTabCount,
        commandSummary: commandSummary(),
        featureTimings: featureTimings.slice(-32),
      };
    },
  };

  window.__TURING_OBSERVABILITY__ = {
    version: 1,
    recordCommand(command, meta = {}) {
      const type = boundedText(command?.type, 96);
      if (!type) return;
      commandCounts.set(type, (commandCounts.get(type) || 0) + 1);
      pushBounded(commandEvents, {
        type,
        atMs: Number(performance.now().toFixed(2)),
        payloadBytes: Number(meta.payloadBytes || 0),
      }, MAX_OBSERVABILITY_EVENTS);
    },
    recordFeatureTiming(name, durationMs, detail = {}) {
      const duration = Number(durationMs);
      if (!Number.isFinite(duration) || duration < 0) return false;
      pushBounded(featureTimings, {
        name: boundedText(name, 80),
        durationMs: Number(duration.toFixed(3)),
        category: boundedText(detail.category || "runtime", 40),
        atMs: Number(performance.now().toFixed(2)),
      }, MAX_FEATURE_TIMINGS);
      return true;
    },
    recordDataReload(data) {
      window.__TURING_RUNTIME__.dataReloadStatus = "ok";
      window.__TURING_RUNTIME__.dataReloadAtMs = Number(performance.now().toFixed(2));
      window.__TURING_RUNTIME__.dataUpdated = data?.updated || null;
      window.__TURING_RUNTIME__.lastDataError = null;
      this.recordTestResults(data?.developer?.test_results || null);
    },
    recordDataError(error) {
      window.__TURING_RUNTIME__.dataReloadStatus = "error";
      window.__TURING_RUNTIME__.dataReloadAtMs = Number(performance.now().toFixed(2));
      window.__TURING_RUNTIME__.lastDataError = error?.message || String(error);
    },
    recordTestResults(report) {
      window.__TURING_RUNTIME__.testSummary = report?.summary || null;
    },
    snapshot() {
      return {
        runtime: window.__TURING_RUNTIME__?.snapshot?.() || null,
        commandSummary: commandSummary(),
        featureTimings: featureTimings.slice(-32),
        dataUpdated: window.__TURING_SHELL_DATA__?.updated || null,
        testSummary: window.__TURING_SHELL_DATA__?.developer?.test_results?.summary || null,
        lastDataError: window.__TURING_SHELL_DATA_ERROR__ || null,
      };
    },
  };

  return window.__TURING_RUNTIME__;
}

export function emitRuntimeReady(bridgeEnabled, runtime = window.__TURING_RUNTIME__) {
  const record = [
    RUNTIME_READY_PREFIX,
    runtime.version,
    runtime.sourceSha256,
    runtime.tokensSha256,
  ].join("\t");
  try {
    const params = new URL(window.location.href).searchParams;
    // Same parsed check as the engine bridge: a startsWith test accepts
    // "http://127.0.0.1:1@evil.example/" as loopback.
    const endpoint = loopbackEngineEndpoint(params.get("turing_engine_http"));
    const token = params.get("turing_engine_token") || "";
    if (endpoint && typeof fetch === "function") {
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: token ? { "x-turing-engine-token": token } : undefined,
        body: record,
      }).catch(() => {});
    }
  } catch {
    // Console logging remains the diagnostic fallback.
  }
  if (!bridgeEnabled || typeof console === "undefined" || typeof console.log !== "function") return;
  // The native host receives provenance only; no page or command payload is
  // included in this readiness record.
  console.log(record);
}
