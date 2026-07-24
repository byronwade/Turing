const SHELL_DATA_EVENT = "turing:shell-data";
const DEFAULT_POLL_MS = 750;
const LIVE_DATA_API_VERSION = 1;

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function liveDataEnabled() {
  try {
    return new URL(window.location.href).searchParams.get("turing_live_data") === "1";
  } catch {
    return false;
  }
}

async function loadShellData(fetchImpl = fetch) {
  const ts = Date.now();
  const response = await fetchImpl(`./shell-data.json?ts=${ts}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`shell-data.json ${response.status}`);
  const data = await response.json();
  try {
    const resultsResponse = await fetchImpl(`./test-results.json?ts=${ts}`, { cache: "no-store" });
    if (resultsResponse.ok) {
      data.developer = data.developer || {};
      data.developer.test_results = await resultsResponse.json();
    }
  } catch {
    // Missing test results should not block editable shell data.
  }
  return data;
}

function publishShellData(data) {
  window.__TURING_SHELL_DATA__ = data;
  window.__TURING_OBSERVABILITY__?.recordDataReload?.(data);
  window.dispatchEvent(new CustomEvent(SHELL_DATA_EVENT, { detail: data }));
}

export function installLiveDataReload({ pollMs = DEFAULT_POLL_MS } = {}) {
  let lastSerialized = "";
  let stopped = false;
  let lastResult = {
    ok: false,
    changed: false,
    status: "pending",
    updated: null,
    durationMs: null,
    error: null,
  };

  const refresh = async () => {
    const started = nowMs();
    try {
      const data = await loadShellData();
      const serialized = JSON.stringify(data);
      const changed = serialized !== lastSerialized;
      if (changed) {
        lastSerialized = serialized;
        publishShellData(data);
      }
      document.documentElement.dataset.turingDataReload = "ok";
      const durationMs = Number((nowMs() - started).toFixed(3));
      window.__TURING_OBSERVABILITY__?.recordFeatureTiming?.("data.reload", durationMs, {
        category: "ui",
        changed,
      });
      lastResult = {
        ok: true,
        changed,
        status: "ok",
        updated: data?.updated || null,
        durationMs,
        error: null,
      };
      return lastResult;
    } catch (error) {
      document.documentElement.dataset.turingDataReload = "error";
      window.__TURING_SHELL_DATA_ERROR__ = error?.message || String(error);
      window.__TURING_OBSERVABILITY__?.recordDataError?.(error);
      const durationMs = Number((nowMs() - started).toFixed(3));
      window.__TURING_OBSERVABILITY__?.recordFeatureTiming?.("data.reload.error", durationMs, {
        category: "ui",
      });
      lastResult = {
        ok: false,
        changed: false,
        status: "error",
        updated: null,
        durationMs,
        error: error?.message || String(error),
      };
      return lastResult;
    }
  };

  const controller = {
    version: LIVE_DATA_API_VERSION,
    refresh,
    snapshot() {
      return {
        ...lastResult,
        livePolling: liveDataEnabled() && !stopped,
        pollMs,
      };
    },
    stop() {
      stopped = true;
    },
  };

  window.__TURING_LIVE_DATA__ = controller;
  refresh();
  if (liveDataEnabled()) {
    const timer = setInterval(() => {
      if (!stopped) refresh();
    }, pollMs);
    const stop = controller.stop;
    controller.stop = () => {
      stop();
      clearInterval(timer);
    };
    return controller;
  }

  return controller;
}

export { SHELL_DATA_EVENT, LIVE_DATA_API_VERSION, loadShellData };
