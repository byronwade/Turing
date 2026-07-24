import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const html = resolve(here, "dist/index.html");
const configuredPort = process.env.TURING_SERVO_WEBDRIVER_PORT
  ? Number(process.env.TURING_SERVO_WEBDRIVER_PORT)
  : null;
const tabs = Math.max(1, Math.min(1000, Number(process.env.TURING_STARTUP_TABS || 240)));
const runs = Math.max(1, Math.min(25, Number(process.env.TURING_STARTUP_RUNS || 3)));
const targetMs = Number(process.env.TURING_STARTUP_TARGET_MS || 30);
const bootSurfaceAttachTargetMs = Number(process.env.TURING_BOOT_SURFACE_ATTACH_TARGET_MS || 10);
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

const basePageUrl = new URL(pathToFileURL(html).href);
basePageUrl.searchParams.set("turing_engine_bridge", "1");
basePageUrl.searchParams.set("turing_platform", "windows");
basePageUrl.searchParams.set("turing_tabs", String(tabs));
const processBaseline = await listBrowserTestProcesses();

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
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

async function request(portNumber, path, options = {}) {
  const body = options.body || "";
  const timeoutMs = options.timeoutMs || 30000;
  const text = await new Promise((resolvePromise, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port: portNumber,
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
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Servo request ${path} timed out after ${timeoutMs}ms`));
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

async function waitForServo(portNumber) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const status = await request(portNumber, "/status", { method: "GET", timeoutMs: 1000 });
      if (status.ready) return;
    } catch {
      // Servo needs time to bind WebDriver.
    }
    await sleep(125);
  }
  throw new Error("Servo WebDriver did not become ready");
}

async function execute(portNumber, sessionId, script) {
  return request(portNumber, `/session/${sessionId}/execute/sync`, {
    method: "POST",
    body: JSON.stringify({ script, args: [] }),
  });
}

async function waitForShellReady(portNumber, sessionId) {
  const started = performance.now();
  let lastSnapshot = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const snapshot = await execute(portNumber, sessionId, `const root = document.querySelector('.stage.nova');
        const runtime = window.__TURING_RUNTIME__?.snapshot?.() || null;
        return {
          mounted: Boolean(root),
          tabCount: Number(root?.dataset.tabCount || 0),
          visibleTabCount: Number(root?.dataset.visibleTabCount || 0),
          renderedTabChips: document.querySelectorAll('.ttab[data-id]').length,
          overflowText: document.querySelector('.ovf .mono')?.textContent || '',
          shellReadyMs: runtime?.shellReadyMs ?? null,
          bootSurfaceAttachMs: Number(document.documentElement.dataset.turingBootSurfaceAttachMs || NaN),
          bootSurfaceRequested: document.documentElement.dataset.turingBootSurfaceRequested === '1',
          runtimeTabCount: runtime?.tabCount ?? 0,
          runtimeVisibleTabCount: runtime?.visibleTabCount ?? 0,
          runtimeExists: Boolean(window.__TURING_RUNTIME__),
          bootError: document.documentElement.dataset.turingBootError || '',
          rootHtml: document.getElementById('root')?.innerHTML?.slice(0, 240) || '',
          scripts: [...document.scripts].map((script) => script.src || 'inline'),
        };`);
      lastSnapshot = snapshot;
      if (snapshot.mounted && Number.isFinite(snapshot.shellReadyMs)) {
        return { ...snapshot, webdriverPollMs: Number((performance.now() - started).toFixed(2)) };
      }
    } catch {
      // The page can be between documents while Servo loads file URLs.
    }
    await sleep(25);
  }
  throw new Error(`Nova shell did not report shellReadyMs: ${JSON.stringify(lastSnapshot)}`);
}

async function runOnce(index) {
  const runPort = configuredPort ? configuredPort + index : await findOpenPort();
  const child = spawn(servo, [
    "--webdriver",
    String(runPort),
    "-z",
    "--no-native-titlebar",
    "--window-size",
    "1440x900",
    basePageUrl.href,
  ], {
    cwd: here,
    env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
    stdio: ["ignore", "ignore", "ignore"],
    windowsHide: true,
  });
  let sessionId;
  const processStarted = performance.now();
  try {
    await waitForServo(runPort);
    const webdriverReadyMs = Number((performance.now() - processStarted).toFixed(2));
    const sessionStarted = performance.now();
    const session = await request(runPort, "/session", {
      method: "POST",
      body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
    });
    sessionId = session.sessionId;
    const sessionCreateMs = Number((performance.now() - sessionStarted).toFixed(2));
    const shell = await waitForShellReady(runPort, sessionId);
    if (shell.tabCount !== tabs || shell.runtimeTabCount !== tabs) {
      throw new Error(`startup tab count mismatch: ${JSON.stringify(shell)}`);
    }
    if (shell.visibleTabCount > 64 || shell.renderedTabChips > 72) {
      throw new Error(`startup rendered too many tab nodes: ${JSON.stringify(shell)}`);
    }
    if (shell.runtimeVisibleTabCount !== shell.visibleTabCount) {
      throw new Error(`startup runtime visible count mismatch: ${JSON.stringify(shell)}`);
    }
    return {
      run: index + 1,
      tabs,
      shellReadyMs: shell.shellReadyMs,
      webdriverPollMs: shell.webdriverPollMs,
      webdriverReadyMs,
      sessionCreateMs,
      visibleTabCount: shell.visibleTabCount,
      renderedTabChips: shell.renderedTabChips,
      overflowText: shell.overflowText,
      bootSurfaceRequested: shell.bootSurfaceRequested,
      bootSurfaceAttachMs: shell.bootSurfaceAttachMs,
    };
  } finally {
    if (sessionId) {
      try {
        await request(runPort, `/session/${sessionId}`, { method: "DELETE", timeoutMs: 1500 });
      } catch {
        // Servo may already be shutting down after a failed run.
      }
    }
    await terminateProcessTree(child, "startup benchmark Servo");
  }
}

const samples = [];
for (let i = 0; i < runs; i += 1) {
  samples.push(await runOnce(i));
}

const sortedShell = samples.map((sample) => sample.shellReadyMs).sort((a, b) => a - b);
const sortedBootSurfaceAttach = samples
  .map((sample) => sample.bootSurfaceAttachMs)
  .filter(Number.isFinite)
  .sort((a, b) => a - b);
const p50 = sortedShell[Math.floor(sortedShell.length * 0.5)];
const p95 = sortedShell[Math.min(sortedShell.length - 1, Math.floor(sortedShell.length * 0.95))];
const bootAttachP95 = sortedBootSurfaceAttach[Math.min(sortedBootSurfaceAttach.length - 1, Math.floor(sortedBootSurfaceAttach.length * 0.95))];
const result = {
  tabs,
  runs,
  targetMs,
  bootSurfaceAttachTargetMs,
  p50ShellReadyMs: p50,
  p95ShellReadyMs: p95,
  p95BootSurfaceAttachMs: bootAttachP95,
  metTarget: p95 <= targetMs,
  metBootSurfaceAttachTarget: Number.isFinite(bootAttachP95) && bootAttachP95 <= bootSurfaceAttachTargetMs,
  samples,
  note: "This measures Nova shell readiness for generated shell tabs. Use stress:real-tabs for actual website tab load stress.",
};

console.log(JSON.stringify(result, null, 2));
if (!result.metTarget) {
  throw new Error(`startup exceeded ${targetMs}ms target: p95=${p95.toFixed(2)}ms`);
}
if (!result.metBootSurfaceAttachTarget) {
  throw new Error(`boot surface attach exceeded ${bootSurfaceAttachTargetMs}ms target: p95=${bootAttachP95?.toFixed?.(2) ?? "missing"}ms`);
}
await assertNoNewBrowserTestProcesses("startup benchmark", processBaseline);
