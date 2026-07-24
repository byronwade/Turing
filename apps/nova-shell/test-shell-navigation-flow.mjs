import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const html = resolve(here, "dist/index.html");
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

const port = Number(process.env.TURING_SERVO_WEBDRIVER_PORT || await findOpenPort());
const shellUrl = new URL(pathToFileURL(html).href);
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
    req.setTimeout(options.timeoutMs || 30000, () => {
      req.destroy(new Error(`Servo request ${path} timed out`));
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

async function waitForNavigationActions() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const ready = await execute(`return Boolean(
        window.__TURING_RUNTIME__?.snapshot?.().fullShellReadyMs
          && window.__TURING_UI_ACTIONS__?.navigate
          && window.__TURING_UI_ACTIONS__?.back
          && window.__TURING_UI_ACTIONS__?.forward
          && window.__TURING_UI_ACTIONS__?.reload
          && window.__TURING_UI_ACTIONS__?.hardReload
          && window.__TURING_UI_ACTIONS__?.openTab
          && window.__TURING_UI_ACTIONS__?.snapshot
          && window.__TURING_SHELL_API__?.navigation?.navigate
          && window.__TURING_SHELL_API__?.tabs?.create
      );`);
      if (ready) return;
    } catch {
      // The document can still be initializing.
    }
    await sleep(100);
  }
  throw new Error("Nova shell navigation actions did not become ready");
}

async function snapshot() {
  return execute("return window.__TURING_SHELL_API__.snapshot().shell;");
}

async function action(source) {
  const result = await execute(source);
  await sleep(180);
  return result;
}

function hasHonestRealLoadState(tab) {
  return tab?.actualNetwork === true
    && ["loading", "complete", "error"].includes(tab?.status);
}

function hasHonestReloadState(tab, href) {
  return tab?.browserHref === href && hasHonestRealLoadState(tab);
}

async function dragInactiveTabChipWithoutSwitching() {
  const result = await execute(`return (() => {
    const shell = window.__TURING_SHELL_API__.snapshot().shell;
    const activeBefore = shell.activeTab && shell.activeTab.id;
    const target = [...document.querySelectorAll('.ttab[data-id]')]
      .find((node) => Number(node.dataset.id) !== activeBefore);
    if (!target) return { skipped: true, reason: 'no inactive tab chip', activeBefore };
    const rect = target.getBoundingClientRect();
    const startX = rect.left + Math.max(8, Math.min(rect.width - 8, rect.width / 2));
    const startY = rect.top + rect.height / 2;
    const pointerBase = {
      bubbles: true,
      cancelable: true,
      pointerId: 41,
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: startX,
      clientY: startY,
    };
    target.dispatchEvent(new PointerEvent('pointerdown', pointerBase));
    target.dispatchEvent(new PointerEvent('pointermove', {
      ...pointerBase,
      clientX: startX + 18,
      clientY: startY + 2,
    }));
    target.dispatchEvent(new PointerEvent('pointerup', {
      ...pointerBase,
      buttons: 0,
      clientX: startX + 18,
      clientY: startY + 2,
    }));
    target.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX: startX + 18,
      clientY: startY + 2,
    }));
    const activeAfter = window.__TURING_SHELL_API__.snapshot().shell.activeTab.id;
    return {
      skipped: false,
      targetId: Number(target.dataset.id),
      activeBefore,
      activeAfter,
      unchanged: activeBefore === activeAfter,
    };
  })();`);
  await sleep(180);
  return result;
}

async function stopChild() {
  await terminateProcessTree(child, "shell navigation Servo");
}

try {
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;
  await waitForNavigationActions();

  const initial = await snapshot();
  const dragSwitchGuard = await dragInactiveTabChipWithoutSwitching();
  await action("return window.__TURING_SHELL_API__.navigation.navigate('https://example.com/nav-alpha');");
  const first = await snapshot();
  await action("return window.__TURING_SHELL_API__.navigation.navigate('https://example.com/nav-beta');");
  const second = await snapshot();
  const backResult = await action("return window.__TURING_SHELL_API__.navigation.back();");
  const backed = await snapshot();
  const forwardResult = await action("return window.__TURING_SHELL_API__.navigation.forward();");
  const forwarded = await snapshot();
  await action("return window.__TURING_SHELL_API__.navigation.reload();");
  const reloaded = await snapshot();
  const hardReloadResult = await action("return window.__TURING_SHELL_API__.navigation.hardReload();");
  const hardReloaded = await snapshot();
  await action("return window.__TURING_SHELL_API__.tabs.create(null, 'https://example.org/nav-open');");
  const opened = await snapshot();
  const duplicateResult = await action("return window.__TURING_SHELL_API__.tabs.duplicate(window.__TURING_SHELL_API__.snapshot().shell.activeTab.id);");
  const duplicated = await snapshot();
  const closeResult = await action("return window.__TURING_SHELL_API__.tabs.close(window.__TURING_SHELL_API__.snapshot().shell.activeTab.id);");
  await sleep(220);
  const closed = await snapshot();
  const reopenResult = await action("return window.__TURING_SHELL_API__.tabs.reopenClosed();");
  const reopened = await snapshot();
  await action("return window.__TURING_SHELL_API__.navigation.navigate('https://doubleclick.net/pagead/ad.js');");
  const blocked = await snapshot();
  await action("return window.__TURING_SHELL_API__.tabs.create();");
  const blank = await snapshot();
  const observed = await execute("return window.__TURING_OBSERVABILITY__.snapshot();");
  const counts = observed?.commandSummary?.counts || {};
  const loadDispatchTimings = (observed?.featureTimings || [])
    .filter((item) => String(item?.name || "").startsWith("shell.load.dispatch."));
  const slowLoadDispatchTimings = loadDispatchTimings.filter((item) => Number(item.durationMs) > 10);
  const loadDispatchNames = new Set(loadDispatchTimings.map((item) => item.name));

  if (initial.tabCount < 1
    || dragSwitchGuard.skipped
    || dragSwitchGuard.unchanged !== true
    || first.activeTab?.url !== "example.com/nav-alpha"
    || first.activeTab?.browserHref !== "https://example.com/nav-alpha"
    || first.activeTab?.actualNetwork !== true
    || first.canBack !== true
    || second.activeTab?.url !== "example.com/nav-beta"
    || second.canBack !== true
    || second.canForward !== false
    || backResult !== true
    || backed.activeTab?.url !== "example.com/nav-alpha"
    || backed.canForward !== true
    || forwardResult !== true
    || forwarded.activeTab?.url !== "example.com/nav-beta"
    || !hasHonestReloadState(reloaded.activeTab, "https://example.com/nav-beta")
    || hardReloadResult !== true
    || !hasHonestReloadState(hardReloaded.activeTab, "https://example.com/nav-beta")
    || opened.activeTab?.url !== "example.org/nav-open"
    || opened.activeTab?.browserHref !== "https://example.org/nav-open"
    || opened.tabCount !== initial.tabCount + 1
    || duplicateResult !== true
    || duplicated.activeTab?.url !== "example.org/nav-open"
    || duplicated.activeTab?.browserHref !== "https://example.org/nav-open"
    || !hasHonestRealLoadState(duplicated.activeTab)
    || duplicated.tabCount !== initial.tabCount + 2
    || closeResult !== true
    || closed.tabCount !== initial.tabCount + 1
    || reopenResult !== true
    || reopened.activeTab?.url !== "example.org/nav-open"
    || reopened.activeTab?.browserHref !== "https://example.org/nav-open"
    || !hasHonestRealLoadState(reopened.activeTab)
    || reopened.tabCount !== initial.tabCount + 2
    || blocked.activeTab?.url !== "doubleclick.net/pagead/ad.js"
    || blocked.activeTab?.browserHref !== "https://doubleclick.net/pagead/ad.js"
    || blocked.activeTab?.loadMode !== "blocked"
    || blocked.activeTab?.actualNetwork !== false
    || blocked.activeTab?.status !== "error"
    || blank.activeTab?.url !== "nova://newtab"
    || blank.tabCount !== initial.tabCount + 3
    || (counts["navigation.navigate"] || 0) < 3
    || (counts["navigation.history"] || 0) < 2
    || (counts["navigation.reload"] || 0) < 1
    || (counts["navigation.hard-reload"] || 0) < 1
    || (counts["tabs.create"] || 0) < 4
    || (counts["tabs.close.request"] || 0) < 1
    || (counts["browser.surface.attach"] || 0) < 1
    || (counts["browser.load.fail"] || 0) < 1
    || (counts["browser.load.start"] || 0) < 9
    || !loadDispatchNames.has("shell.load.dispatch.navigate")
    || !loadDispatchNames.has("shell.load.dispatch.history")
    || !loadDispatchNames.has("shell.load.dispatch.reload")
    || !loadDispatchNames.has("shell.load.dispatch.open-new")
    || !loadDispatchNames.has("shell.load.dispatch.duplicate")
    || !loadDispatchNames.has("shell.load.dispatch.reopen")
    || slowLoadDispatchTimings.length > 0) {
    throw new Error(`shell navigation flow failed: ${JSON.stringify({
      initial,
      dragSwitchGuard,
      first,
      second,
      backResult,
      backed,
      forwardResult,
      forwarded,
      reloaded,
      hardReloadResult,
      hardReloaded,
      opened,
      duplicateResult,
      duplicated,
      closeResult,
      closed,
      reopenResult,
      reopened,
      blocked,
      blank,
      counts,
      loadDispatchTimings,
      slowLoadDispatchTimings,
    })}`);
  }

  const maxLoadDispatchMs = loadDispatchTimings.reduce((max, item) => Math.max(max, Number(item.durationMs || 0)), 0);

  console.log(JSON.stringify({
    kind: "shell-navigation-flow",
    initialTabs: initial.tabCount,
    finalTabs: blank.tabCount,
    dragSwitchGuard,
    navigateCommands: counts["navigation.navigate"] || 0,
    historyCommands: counts["navigation.history"] || 0,
    reloadCommands: counts["navigation.reload"] || 0,
    hardReloadCommands: counts["navigation.hard-reload"] || 0,
    tabCreateCommands: counts["tabs.create"] || 0,
    tabCloseCommands: counts["tabs.close.request"] || 0,
    browserSurfaceAttach: counts["browser.surface.attach"] || 0,
    browserLoadStarts: counts["browser.load.start"] || 0,
    browserLoadFails: counts["browser.load.fail"] || 0,
    loadDispatchTimings: loadDispatchTimings.length,
    maxLoadDispatchMs: Number(maxLoadDispatchMs.toFixed(3)),
    blockedLoadMode: blocked.activeTab.loadMode,
    activeUrl: blank.activeTab.url,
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
  await assertNoNewBrowserTestProcesses("shell navigation flow", processBaseline, { ownerPid: child.pid });
}
