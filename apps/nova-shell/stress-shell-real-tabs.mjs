import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DEFAULT_REAL_STRESS_URLS } from "./src/browser-session-model.js";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const html = resolve(here, "dist/index.html");
const argv = process.argv.slice(2);
const argValue = (name) => {
  const prefix = `${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) || null;
};
const configuredPort = argValue("--port") || process.env.TURING_SERVO_WEBDRIVER_PORT || null;
const count = Math.max(1, Math.min(1000, Number(argValue("--count") || process.env.TURING_SHELL_REAL_TAB_COUNT || 240)));
const timeoutMs = Math.max(5000, Number(argValue("--timeout-ms") || process.env.TURING_SHELL_REAL_TAB_TIMEOUT_MS || 30000));
const maxOpenMs = Math.max(1, Number(argValue("--max-open-ms") || process.env.TURING_SHELL_REAL_TAB_MAX_OPEN_MS || 150));
const maxRenderedTabs = Math.max(16, Number(argValue("--max-rendered-tabs") || process.env.TURING_SHELL_REAL_TAB_MAX_RENDERED || 72));
const maxAttachedLoads = Math.max(1, Number(argValue("--max-attached-loads") || process.env.TURING_SHELL_REAL_TAB_MAX_ATTACHED || 3));
const consoleBridge = argv.includes("--console-bridge") || process.env.TURING_SHELL_REAL_TAB_CONSOLE_BRIDGE === "1";
const candidates = [
  process.env.TURING_SERVO,
  "C:\\ts\\servo\\target\\debug\\servoshell.exe",
  "C:\\ts\\servo\\target\\release\\servoshell.exe",
].filter(Boolean);
const servo = candidates.find((candidate) => existsSync(candidate));

if (!servo) {
  throw new Error("Servo was not found; set TURING_SERVO to a servoshell executable");
}
if (!existsSync(html)) {
  throw new Error("Nova shell is not built; run npm run check first");
}

async function findOpenPort() {
  return new Promise((resolvePromise, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === "string") {
          reject(new Error("could not allocate a local Servo WebDriver port"));
          return;
        }
        resolvePromise(address.port);
      });
    });
  });
}

const port = configuredPort ? Number(configuredPort) : await findOpenPort();
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`invalid Servo WebDriver port: ${configuredPort}`);
}

const shellUrl = new URL(pathToFileURL(html).href);
if (consoleBridge) shellUrl.searchParams.set("turing_engine_bridge", "1");
shellUrl.searchParams.set("turing_platform", "windows");

const processBaseline = await listBrowserTestProcesses();
const child = spawn(servo, ["--webdriver", String(port), "-z", "--no-native-titlebar", "--window-size", "1440x900", shellUrl.href], {
  cwd: here,
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: ["ignore", "ignore", "ignore"],
  windowsHide: true,
});

let sessionId;

async function request(path, options = {}) {
  const body = options.body || "";
  const text = await new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: options.method || "GET",
        agent: false,
        headers: {
          "content-type": "application/json",
          ...(body ? { "content-length": Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        let responseText = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { responseText += chunk; });
        res.on("end", () => resolvePromise({ statusCode: res.statusCode || 0, text: responseText }));
      },
    );
    req.setTimeout(options.timeoutMs || timeoutMs, () => {
      req.destroy(new Error(`Servo request ${path} timed out after ${options.timeoutMs || timeoutMs}ms`));
    });
    req.on("error", reject);
    req.end(body);
  });
  let parsed;
  try {
    parsed = text.text ? JSON.parse(text.text) : {};
  } catch {
    throw new Error(`Servo returned non-JSON for ${path}: ${text.text.slice(0, 200)}`);
  }
  if (text.statusCode < 200 || text.statusCode >= 300 || parsed.value?.error) {
    throw new Error(`Servo WebDriver ${path} failed: ${text.text.slice(0, 500)}`);
  }
  return parsed.value;
}

async function waitForServo() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const status = await request("/status", { method: "GET", timeoutMs: 1500 });
      if (status.ready) return;
    } catch {
      // Servo needs a short startup window before WebDriver binds.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error("Servo WebDriver did not become ready");
}

async function execute(script) {
  return request(`/session/${sessionId}/execute/sync`, {
    method: "POST",
    body: JSON.stringify({ script, args: [] }),
  });
}

const sleep = (milliseconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

async function waitForShellActions() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const ready = await execute(`return Boolean(
        window.__TURING_RUNTIME__?.snapshot?.().fullShellReadyMs
          && window.__TURING_UI_ACTIONS__?.stressOpenRealTabs
          && document.querySelector('.stage.nova:not(.boot)')
      );`);
      if (ready) return;
    } catch {
      // The document can still be initializing while Servo finishes loading.
    }
    await sleep(100);
  }
  throw new Error("Nova shell stress actions did not become ready");
}

function stressUrl(url, index) {
  const parsed = new URL(url);
  parsed.searchParams.set("turing_shell_real_tab", String(index + 1));
  return parsed.href;
}

async function stopChild() {
  await terminateProcessTree(child, "shell real-tab Servo");
}

try {
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;
  await waitForShellActions();

  const urls = Array.from({ length: count }, (_, index) => (
    stressUrl(DEFAULT_REAL_STRESS_URLS[index % DEFAULT_REAL_STRESS_URLS.length], index)
  ));
  const result = await execute(`return window.__TURING_UI_ACTIONS__.stressOpenRealTabs(
    ${JSON.stringify(urls)},
    { count: ${count}, replaceExisting: true }
  );`);
  await sleep(150);
  const snapshot = await execute(`const root = document.querySelector('.stage.nova');
    const runtime = window.__TURING_RUNTIME__?.snapshot?.() || null;
    const observability = window.__TURING_OBSERVABILITY__?.snapshot?.() || null;
    return {
      result: ${JSON.stringify(result)},
      tabCount: Number(root?.dataset.tabCount || 0),
      visibleTabCount: Number(root?.dataset.visibleTabCount || 0),
      renderedTabChips: document.querySelectorAll('.ttab[data-id], .vtab[data-id]').length,
      browserAttachedLoads: Number(root?.dataset.browserAttachedLoads || 0),
      browserSuspendedTabs: Number(root?.dataset.browserSuspendedTabs || 0),
      browserNetworkTabs: Number(root?.dataset.browserNetworkTabs || 0),
      stressDataset: Number(document.documentElement.dataset.turingStressRealTabs || 0),
      activeText: document.querySelector('.ttab.on, .vtab.on')?.innerText || '',
      runtime,
      observability,
      errors: window.__TURING_VERIFY_ERRORS__ || [],
    };`);
  const counts = snapshot.observability?.commandSummary?.counts || {};
  const tabCommandsObserved = (counts["tabs.create"] || 0) >= count || (counts["tabs.bulk-create"] || 0) >= 1;
  const loadCommandsObserved = (counts["browser.load.start"] || 0) >= count || (counts["browser.load.batch-start"] || 0) >= 1;
  const surfaceAttachObserved = (counts["browser.surface.attach"] || 0) >= 1;
  if (result.created !== count
    || result.tabCommands !== count
    || result.loadStartCommands !== count
    || result.actualNetwork !== count
    || result.simulated !== 0
    || result.durationMs > maxOpenMs
    || snapshot.tabCount !== count
    || snapshot.runtime?.tabCount !== count
    || snapshot.visibleTabCount > maxRenderedTabs
    || snapshot.renderedTabChips > maxRenderedTabs
    || snapshot.browserAttachedLoads > maxAttachedLoads
    || snapshot.browserNetworkTabs < result.actualNetwork
    || snapshot.stressDataset !== count
    || !tabCommandsObserved
    || !loadCommandsObserved
    || !surfaceAttachObserved
    || !snapshot.observability?.featureTimings?.some((item) => item.name === "shell.real-tabs.open")) {
    throw new Error(`shell real-tab stress assertion failed: ${JSON.stringify(snapshot)}`);
  }

  console.log(JSON.stringify({
    kind: "shell-real-tabs",
    count,
    created: result.created,
    actualNetwork: result.actualNetwork,
    simulated: result.simulated,
    openMs: result.durationMs,
    tabCount: snapshot.tabCount,
    visibleTabCount: snapshot.visibleTabCount,
    renderedTabChips: snapshot.renderedTabChips,
    browserAttachedLoads: snapshot.browserAttachedLoads,
    browserSuspendedTabs: snapshot.browserSuspendedTabs,
    commandMode: result.commandMode,
    commandCounts: {
      tabsCreate: counts["tabs.create"] || 0,
      tabsBulkCreate: counts["tabs.bulk-create"] || 0,
      browserLoadStart: counts["browser.load.start"] || 0,
      browserLoadBatchStart: counts["browser.load.batch-start"] || 0,
      browserSurfaceAttach: counts["browser.surface.attach"] || 0,
      browserSurfaceDetach: counts["browser.surface.detach"] || 0,
      tabCommands: result.tabCommands,
      loadStartCommands: result.loadStartCommands,
    },
  }, null, 2));
} finally {
  if (sessionId) {
    try {
      await request(`/session/${sessionId}`, { method: "DELETE", timeoutMs: 1500 });
    } catch {
      // The browser may already be gone after a failed stress run.
    }
  }
  await stopChild();
  await assertNoNewBrowserTestProcesses("shell real-tab stress", processBaseline, { ownerPid: child.pid });
}
