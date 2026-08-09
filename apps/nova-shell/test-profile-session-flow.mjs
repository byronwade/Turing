import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createNetServer } from "node:net";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PROFILE_SESSION_STORAGE_KEY } from "./src/profile-session-model.js";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const html = resolve(here, "dist/index.html");
const dist = resolve(here, "dist");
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
    const server = createNetServer();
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

async function serveShell() {
  const shellPort = await findOpenPort();
  const server = createHttpServer(async (req, res) => {
    try {
      const requested = new URL(req.url || "/", `http://127.0.0.1:${shellPort}`);
      const pathname = requested.pathname === "/" ? "/index.html" : requested.pathname;
      const target = resolve(dist, `.${decodeURIComponent(pathname)}`);
      if (!target.startsWith(dist)) {
        res.writeHead(403).end("forbidden");
        return;
      }
      const bytes = await readFile(target);
      const type = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
      }[extname(target)] || "application/octet-stream";
      res.writeHead(200, {
        "content-type": type,
        "cache-control": "no-store",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  await new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(shellPort, "127.0.0.1", resolvePromise);
  });
  return {
    url: `http://127.0.0.1:${shellPort}/index.html`,
    close: () => new Promise((resolvePromise) => server.close(resolvePromise)),
  };
}

const port = Number(process.env.TURING_SERVO_WEBDRIVER_PORT || await findOpenPort());
const shellServer = await serveShell();
const shellUrl = new URL(shellServer.url);
shellUrl.searchParams.set("turing_platform", "windows");
shellUrl.searchParams.set("turing_profile_flow", String(Date.now()));

const processBaseline = await listBrowserTestProcesses();
const child = spawn(servo, ["--webdriver", String(port), "-z", "--no-native-titlebar", "--window-size", "1280x820", shellUrl.href], {
  cwd: here,
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: ["ignore", "ignore", "ignore"],
  windowsHide: true,
});

let sessionId;

async function request(path, options = {}) {
  const body = options.body || "";
  const response = await new Promise((resolvePromise, reject) => {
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
    req.setTimeout(options.timeoutMs || 30000, () => {
      req.destroy(new Error(`Servo request ${path} timed out`));
    });
    req.on("error", reject);
    req.end(body);
  });
  let parsed;
  try {
    parsed = response.text ? JSON.parse(response.text) : {};
  } catch {
    throw new Error(`Servo returned non-JSON for ${path}: ${response.text.slice(0, 200)}`);
  }
  if (response.statusCode < 200 || response.statusCode >= 300 || parsed.value?.error) {
    throw new Error(`Servo WebDriver ${path} failed: ${response.text.slice(0, 500)}`);
  }
  return parsed.value;
}

const sleep = (milliseconds) => new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));

async function execute(script) {
  return request(`/session/${sessionId}/execute/sync`, {
    method: "POST",
    body: JSON.stringify({ script, args: [] }),
  });
}

async function waitForServo() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const status = await request("/status", { method: "GET", timeoutMs: 1500 });
      if (status.ready) return;
    } catch {
      // Servo needs a short startup window before WebDriver binds.
    }
    await sleep(250);
  }
  throw new Error("Servo WebDriver did not become ready");
}

async function waitForShellActions() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const ready = await execute(`return Boolean(
        window.__TURING_RUNTIME__?.snapshot?.().fullShellReadyMs
          && window.__TURING_UI_ACTIONS__?.navigate
          && window.__TURING_UI_ACTIONS__?.openTab
          && window.__TURING_UI_ACTIONS__?.snapshot
          && window.__TURING_SHELL_API__?.snapshot
      );`);
      if (ready) return;
    } catch {
      // The shell can still be replacing its boot surface.
    }
    await sleep(100);
  }
  throw new Error("Nova shell profile actions did not become ready");
}

async function snapshot() {
  return execute("return window.__TURING_SHELL_API__.snapshot().shell;");
}

async function waitForSavedProfile(expectedHref) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const raw = await execute(`return window.localStorage.getItem(${JSON.stringify(PROFILE_SESSION_STORAGE_KEY)});`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.tabs?.some((tab) => tab.browserHref === expectedHref || tab.url === expectedHref)) return parsed;
    }
    await sleep(100);
  }
  throw new Error("profile session was not saved after navigation");
}

async function stopChild() {
  await terminateProcessTree(child, "profile session Servo");
}

try {
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;
  await waitForShellActions();

  await execute(`window.localStorage.removeItem(${JSON.stringify(PROFILE_SESSION_STORAGE_KEY)}); return true;`);
  await request(`/session/${sessionId}/refresh`, { method: "POST", body: "{}" });
  await waitForShellActions();

  const initial = await snapshot();
  await execute("return window.__TURING_SHELL_API__.navigation.navigate('https://example.com/session-restore-alpha');");
  await sleep(220);
  const alpha = await snapshot();
  await execute("return window.__TURING_SHELL_API__.tabs.create(null, 'https://example.org/session-restore-beta');");
  await sleep(420);
  const beta = await snapshot();
  const saved = await waitForSavedProfile("https://example.org/session-restore-beta");

  await request(`/session/${sessionId}/refresh`, { method: "POST", body: "{}" });
  await waitForShellActions();
  await sleep(120);
  const restored = await snapshot();

  if (initial.tabCount < 1
    || alpha.activeTab?.browserHref !== "https://example.com/session-restore-alpha"
    || beta.activeTab?.browserHref !== "https://example.org/session-restore-beta"
    || saved.activeTabId !== beta.activeId
    || !saved.flags?.restoreSession
    || saved.tabs.some((tab) => tab.private || tab.incognito || tab.url === "nova://private")
    || !saved.tabs.some((tab) => tab.browserHref === "https://example.com/session-restore-alpha")
    || !saved.tabs.some((tab) => tab.browserHref === "https://example.org/session-restore-beta")
    || restored.activeTab?.browserHref !== "https://example.org/session-restore-beta"
    || restored.activeId !== saved.activeTabId
    || restored.tabCount !== saved.tabs.length) {
    throw new Error(`profile session flow failed: ${JSON.stringify({
      initial,
      alpha,
      beta,
      saved: {
        activeTabId: saved.activeTabId,
        tabCount: saved.tabs?.length,
        restoreSession: saved.flags?.restoreSession,
        urls: saved.tabs?.map((tab) => tab.browserHref || tab.url),
      },
      restored,
    })}`);
  }

  console.log(JSON.stringify({
    kind: "profile-session-flow",
    initialTabs: initial.tabCount,
    savedTabs: saved.tabs.length,
    restoredTabs: restored.tabCount,
    activeHref: restored.activeTab.browserHref,
    restoreSession: saved.flags.restoreSession,
  }, null, 2));
} finally {
  if (sessionId) {
    try {
      await request(`/session/${sessionId}`, { method: "DELETE", timeoutMs: 1500 });
    } catch {
      // The browser may already be gone after a failed test.
    }
  }
  await stopChild();
  await shellServer.close();
  await assertNoNewBrowserTestProcesses("profile session flow", processBaseline, { ownerPid: child.pid });
}
