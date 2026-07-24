import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const argv = process.argv.slice(2);
const argValue = (name) => {
  const prefix = `${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) || null;
};
const configuredPort = argValue("--port") || process.env.TURING_SERVO_WEBDRIVER_PORT || null;
const mode = argValue("--mode") || process.env.TURING_REAL_TAB_STRESS_MODE || "navigation";
const profile = argValue("--profile") || process.env.TURING_REAL_TAB_STRESS_PROFILE || "broad";
const defaultCount = mode === "navigation" ? 6 : 12;
const count = Math.max(1, Math.min(240, Number(argValue("--count") || process.env.TURING_REAL_TAB_STRESS_COUNT || defaultCount)));
const requestTimeoutMs = Math.max(5000, Number(argValue("--timeout-ms") || process.env.TURING_REAL_TAB_REQUEST_TIMEOUT_MS || 45000));
const maxTotalMs = Math.max(0, Number(argValue("--max-total-ms") || process.env.TURING_REAL_TAB_MAX_TOTAL_MS || 0));
const maxContexts = Math.max(1, Number(argValue("--max-contexts") || process.env.TURING_REAL_TAB_MAX_CONTEXTS || count));
const progressEvery = Math.max(1, Number(argValue("--progress-every") || process.env.TURING_REAL_TAB_PROGRESS_EVERY || 10));
const candidates = [
  process.env.TURING_SERVO,
  "C:\\ts\\servo\\target\\debug\\servoshell.exe",
  "C:\\ts\\servo\\target\\release\\servoshell.exe",
].filter(Boolean);
const servo = candidates.find((candidate) => existsSync(candidate));

const broadScenarios = [
  ["https://example.com/", "https://example.com/?turing_back_forward=1"],
  ["https://example.org/", "https://example.org/?turing_back_forward=1"],
  ["https://example.net/", "https://example.net/?turing_back_forward=1"],
  ["https://www.iana.org/domains/reserved", "https://www.iana.org/help/example-domains"],
  ["https://www.w3.org/TR/html52/", "https://www.w3.org/TR/WCAG22/"],
  ["https://www.rfc-editor.org/rfc/rfc9110.html", "https://www.rfc-editor.org/rfc/rfc9112.html"],
];
const fastScenarios = [
  ["https://example.com/", "https://example.com/?turing_back_forward=1"],
  ["https://example.org/", "https://example.org/?turing_back_forward=1"],
  ["https://example.net/", "https://example.net/?turing_back_forward=1"],
  ["https://www.iana.org/domains/reserved", "https://www.iana.org/help/example-domains"],
];
const scenarios = profile === "fast" ? fastScenarios : broadScenarios;

if (!servo) {
  throw new Error("Servo was not found; set TURING_SERVO to a servoshell executable");
}

async function findOpenPort() {
  return new Promise((resolve, reject) => {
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
        resolve(address.port);
      });
    });
  });
}

const port = configuredPort ? Number(configuredPort) : await findOpenPort();
if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  throw new Error(`invalid Servo WebDriver port: ${configuredPort}`);
}
if (count > maxContexts) {
  throw new Error(`refusing to open ${count} browser contexts because max-contexts=${maxContexts}`);
}

const processBaseline = await listBrowserTestProcesses();
const child = spawn(servo, ["--webdriver", String(port), "-z", "--no-native-titlebar", "--window-size", "1200x800", "about:blank"], {
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: ["ignore", "ignore", "ignore"],
  windowsHide: true,
});

let sessionId;

async function request(path, options = {}) {
  const body = options.body || "";
  const timeoutMs = options.timeoutMs || 30000;
  const text = await new Promise((resolve, reject) => {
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
        res.on("end", () => resolve({ statusCode: res.statusCode || 0, text: responseText }));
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

async function waitForServo() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const status = await request("/status", { method: "GET", timeoutMs: 1500 });
      if (status.ready) return;
    } catch {
      // Servo needs a short startup window before WebDriver binds.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Servo WebDriver did not become ready");
}

async function switchTo(handle) {
  await request(`/session/${sessionId}/window`, {
    method: "POST",
    body: JSON.stringify({ handle }),
  });
}

async function navigate(url) {
  const started = performance.now();
  await request(`/session/${sessionId}/url`, {
    method: "POST",
    body: JSON.stringify({ url }),
    timeoutMs: requestTimeoutMs,
  });
  return Math.round(performance.now() - started);
}

async function currentUrl() {
  return request(`/session/${sessionId}/url`, { method: "GET", timeoutMs: 5000 });
}

async function command(path) {
  const started = performance.now();
  await request(`/session/${sessionId}/${path}`, {
    method: "POST",
    body: JSON.stringify({}),
    timeoutMs: requestTimeoutMs,
  });
  return Math.round(performance.now() - started);
}

function stressUrl(url, index) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("turing_real_tab", String(index + 1));
    return parsed.href;
  } catch {
    return url;
  }
}

function assertWithinTotalBudget(started) {
  if (!maxTotalMs) return;
  const elapsedMs = Math.round(performance.now() - started);
  if (elapsedMs > maxTotalMs) {
    throw new Error(`real-tab stress exceeded max-total-ms=${maxTotalMs} after ${elapsedMs}ms`);
  }
}

async function stopChild() {
  await terminateProcessTree(child, "real-tab stress Servo");
}

try {
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;

  const results = [];
  const totalStarted = performance.now();
  let activeHandle = null;
  let maxLiveContexts = 0;
  let openedContexts = 0;
  const updateContextCount = async () => {
    const handles = await request(`/session/${sessionId}/window/handles`, { method: "GET", timeoutMs: 5000 });
    maxLiveContexts = Math.max(maxLiveContexts, handles.length);
    if (handles.length > maxContexts) {
      throw new Error(`real-tab stress exceeded max-contexts=${maxContexts}; live=${handles.length}`);
    }
    return handles;
  };
  const reportProgress = (index) => {
    const ok = results.filter((result) => result.ok).length;
    const failed = results.length - ok;
    const elapsedMs = Math.round(performance.now() - totalStarted);
    console.error(`real-tab stress progress: ${index}/${count} ok=${ok} failed=${failed} liveContexts=${maxLiveContexts} elapsedMs=${elapsedMs} port=${port}`);
  };
  for (let i = 0; i < count; i += 1) {
    assertWithinTotalBudget(totalStarted);
    const scenario = scenarios[i % scenarios.length];
    const [baseUrl, baseNextUrl] = scenario;
    const url = stressUrl(baseUrl, i);
    const nextUrl = stressUrl(baseNextUrl, i);
    try {
      if (i > 0) {
        const opened = await request(`/session/${sessionId}/window/new`, {
          method: "POST",
          body: JSON.stringify({ type: "tab" }),
          timeoutMs: requestTimeoutMs,
        });
        activeHandle = opened.handle;
        await switchTo(activeHandle);
      } else {
        const handles = await updateContextCount();
        activeHandle = handles[0];
        await switchTo(activeHandle);
      }
      openedContexts = Math.max(openedContexts, i + 1);
      const ms = await navigate(url);
      const actions = [];
      if (mode === "navigation") {
        actions.push({ action: "navigate-second", ms: await navigate(nextUrl), url: await currentUrl() });
        actions.push({ action: "back", ms: await command("back"), url: await currentUrl() });
        actions.push({ action: "forward", ms: await command("forward"), url: await currentUrl() });
        actions.push({ action: "refresh", ms: await command("refresh"), url: await currentUrl() });
      }
      results.push({ index: i + 1, url, ms, ok: true, actions });
    } catch (error) {
      results.push({ index: i + 1, url, ms: null, ok: false, error: error.message.slice(0, 180) });
      if (error.message.includes("/window/new") || error.message.includes("/window/handles")) break;
    }
    if ((i + 1) % progressEvery === 0 || i + 1 === count) {
      await updateContextCount();
      reportProgress(i + 1);
    }
  }

  const handles = await updateContextCount().catch(() => []);
  const ok = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok);
  const totalMs = Math.round(performance.now() - totalStarted);
  const sorted = ok.map((result) => result.ms).sort((a, b) => a - b);
  const p50 = sorted.length ? sorted[Math.floor(sorted.length * 0.5)] : null;
  const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : null;

  console.log(JSON.stringify({
    count,
    mode,
    profile,
    port,
    requestedContextBudget: maxContexts,
    openedContexts,
    maxLiveContexts,
    contexts: handles.length,
    ok: ok.length,
    failed: failed.length,
    totalMs,
    p50Ms: p50,
    p95Ms: p95,
    failures: failed,
  }, null, 2));

  if (handles.length !== count || failed.length > 0) {
    throw new Error(`real-tab stress failed: contexts=${handles.length}/${count} failed=${failed.length}`);
  }
} finally {
  if (sessionId) {
    try {
      await request(`/session/${sessionId}`, { method: "DELETE", timeoutMs: 1500 });
    } catch {
      // The browser may already be gone after a failed stress run.
    }
  }
  await stopChild();
  await assertNoNewBrowserTestProcesses("real-tab stress", processBaseline, { ownerPid: child.pid });
}
