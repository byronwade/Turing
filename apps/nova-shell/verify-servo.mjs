import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { request as httpRequest } from "node:http";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const html = resolve(here, "dist/index.html");
const port = Number(process.env.TURING_SERVO_WEBDRIVER_PORT || 7010);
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

const seededTestResults = {
  schema_version: 1,
  updated: "2026-07-22T13:55:55.641Z",
  mode: "servo-fixture",
  summary: { total: 3, passed: 3, failed: 0, skipped: 0, duration_ms: 121229 },
  results: [
    {
      id: "shell-contracts",
      category: "security",
      label: "Shell command and platform contracts",
      command: "npm run test:contracts --prefix apps/nova-shell",
      target: "contract fixture",
      status: "passed",
      duration_ms: 123,
      exit_code: 0,
      output_tail: "fixture",
    },
    {
      id: "command-surface",
      category: "ui",
      label: "Command palette, sidebar, and pane models",
      command: "npm run test:command-surface --prefix apps/nova-shell",
      target: "command fixture",
      status: "passed",
      duration_ms: 78,
      exit_code: 0,
      output_tail: "fixture",
    },
    {
      id: "real-tabs-240",
      category: "performance",
      label: "240 real website tab contexts",
      command: "npm run stress:real-tabs:240:fast --prefix apps/nova-shell",
      target: "stress fixture",
      status: "passed",
      duration_ms: 119794,
      exit_code: 0,
      metrics: {
        kind: "real-tabs",
        count: 240,
        contexts: 240,
        ok: 240,
        failed: 0,
        totalMs: 119794,
        p50Ms: 194,
        p95Ms: 925,
        mode: "open",
        profile: "fast",
      },
      output_tail: "fixture",
    },
  ],
};
const seededShellData = JSON.parse(await readFile(resolve(here, "src/shell-data.json"), "utf8"));
seededShellData.developer = seededShellData.developer || {};
seededShellData.developer.test_results = seededTestResults;
const distTestResultsPath = resolve(here, "dist/test-results.json");
let previousDistTestResults = null;
try {
  previousDistTestResults = await readFile(distTestResultsPath, "utf8");
} catch {
  previousDistTestResults = await readFile(resolve(here, "src/test-results.json"), "utf8");
}
await writeFile(distTestResultsPath, `${JSON.stringify(seededTestResults, null, 2)}\n`);

const base = `http://127.0.0.1:${port}`;
const pageUrl = new URL(pathToFileURL(html).href);
pageUrl.searchParams.set("turing_engine_bridge", "1");
pageUrl.searchParams.set("turing_platform", "windows");
const page = pageUrl.href;
const macosPageUrl = new URL(page);
macosPageUrl.searchParams.set("turing_platform", "macos");
const stressPageUrl = new URL(page);
stressPageUrl.searchParams.set("turing_platform", "windows");
stressPageUrl.searchParams.set("turing_tabs", "240");
const processBaseline = await listBrowserTestProcesses();
const child = spawn(servo, ["--webdriver", String(port), "-z", "--no-native-titlebar", "--window-size", "1440x900", page], {
  cwd: here,
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: ["ignore", "pipe", "ignore"],
  windowsHide: true,
});
child.stdout.on("data", () => {});
let sessionId;

async function request(path, options = {}) {
  const requestBody = options.body || "";
  const text = await new Promise((resolvePromise, reject) => {
    const request = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: options.method || "GET",
        agent: false,
        headers: {
          "content-type": "application/json",
          ...(requestBody ? { "content-length": Buffer.byteLength(requestBody) } : {}),
          ...(options.headers || {}),
        },
      },
      (response) => {
        let responseText = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { responseText += chunk; });
        response.on("end", () => resolvePromise({ statusCode: response.statusCode || 0, text: responseText }));
      },
    );
    request.on("error", (error) => reject(new Error(`Servo request ${path} failed: ${error.message}`)));
    request.end(requestBody);
  });
  let body;
  try {
    body = text.text ? JSON.parse(text.text) : {};
  } catch {
    throw new Error(`Servo returned non-JSON for ${path}: ${text.text.slice(0, 200)}`);
  }
  if (text.statusCode < 200 || text.statusCode >= 300 || body.value?.error) {
    throw new Error(`Servo WebDriver ${path} failed: ${text.text.slice(0, 500)}`);
  }
  return body.value;
}

async function waitForServo() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const status = await request("/status", { method: "GET" });
      if (status.ready) return;
    } catch {
      // Servo needs a short startup window before its WebDriver endpoint binds.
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

async function clickSelector(selector, label) {
  await execute(`const target = document.querySelector(${JSON.stringify(selector)});
    if (!target) throw new Error(${JSON.stringify(`${label} was not rendered`)});
    target.click();
    return true;`);
  await sleep(250);
}

async function clickText(selector, text, label) {
  await execute(`const target = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((element) => element.textContent.trim().includes(${JSON.stringify(text)}));
    if (!target) throw new Error(${JSON.stringify(`${label} was not rendered`)});
    target.click();
    return true;`);
  await sleep(250);
}

async function clickTextExact(selector, text, label) {
  await execute(`const target = [...document.querySelectorAll(${JSON.stringify(selector)})]
    .find((element) => element.textContent.trim() === ${JSON.stringify(text)});
    if (!target) throw new Error(${JSON.stringify(`${label} was not rendered`)});
    target.click();
    return true;`);
  await sleep(250);
}

async function clickTitle(fragment, label) {
  await execute(`const target = [...document.querySelectorAll('button')]
    .find((element) => (element.title || '').toLowerCase().includes(${JSON.stringify(fragment.toLowerCase())}));
    if (!target) throw new Error(${JSON.stringify(`${label} was not rendered`)});
    target.click();
    return true;`);
  await sleep(250);
}

async function runCommand(label) {
  await clickSelector("button.site", `${label} command launcher`);
  await execute(`const input = document.querySelector('.cmd-in input');
    if (!input) throw new Error('Command palette input was not rendered');
    input.focus();
    input.value = ${JSON.stringify(label)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  await execute(`const target = [...document.querySelectorAll('.cmd-it')]
    .find((element) => element.textContent.trim().startsWith(${JSON.stringify(label)}));
    if (!target) throw new Error(${JSON.stringify(`${label} command was not rendered`)});
    target.click();
    return true;`);
  await sleep(350);
}

async function navigateFromActiveTab(value) {
  await clickSelector(".ttab.on, .vtab.on, button.site", `active tab address for ${value}`);
  await execute(`const input = document.querySelector('.cmd-in input');
    if (!input) throw new Error('Command palette input was not rendered');
    input.focus();
    input.value = ${JSON.stringify(value)};
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true,
    }));`);
  await sleep(700);
}

async function activeTabText() {
  return execute("return (document.querySelector('.ttab.on')?.innerText || '').toLowerCase();");
}

async function assertPageText(text, label) {
  const result = await execute(`const page = document.querySelector('.scroll');
    return {
      found: Boolean(page && page.innerText.includes(${JSON.stringify(text)})),
      pageText: page ? page.innerText.slice(0, 240) : '',
      routeText: document.body.innerText.slice(0, 320),
    };`);
  if (!result.found) throw new Error(`${label} was not rendered: ${JSON.stringify(result)}`);
}

async function assertBodyText(text, label) {
  const result = await execute(`return {
    found: document.body.innerText.toLowerCase().includes(${JSON.stringify(text.toLowerCase())}),
    body: document.body.innerText.slice(0, 500),
  };`);
  if (!result.found) throw new Error(`${label} was not rendered: ${JSON.stringify(result)}`);
}

async function waitForSelector(selector, label, timeoutMs = 2500) {
  const attempts = Math.max(1, Math.ceil(timeoutMs / 100));
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (await execute(`return Boolean(document.querySelector(${JSON.stringify(selector)}));`)) return;
    await sleep(100);
  }
  throw new Error(`${label} was not rendered`);
}

async function openCommandPalette(label = "command palette") {
  await execute(`const target = document.querySelector('button.site,.ttab.on,.vtab.on');
    if (target) target.click();
    return Boolean(target);`);
  await sleep(250);
  let hasInput = await execute("return Boolean(document.querySelector('.cmd-in input'));");
  if (!hasInput) {
    await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l', code: 'KeyL', keyCode: 76, which: 76,
      ctrlKey: true, bubbles: true, cancelable: true,
    }));`);
    await sleep(250);
    hasInput = await execute("return Boolean(document.querySelector('.cmd-in input'));");
  }
  if (!hasInput) {
    await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'k', code: 'KeyK', keyCode: 75, which: 75,
      metaKey: true, ctrlKey: true, bubbles: true, cancelable: true,
    }));`);
    await sleep(250);
  }
  await waitForSelector(".cmd-in input", label);
}

async function dismissOverlay(label) {
  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
      bubbles: true, cancelable: true,
    }));`);
  await sleep(250);
  const open = await execute(`return {
    overlays: document.querySelectorAll('.ovl, .sidep, .pop, .tabsrch, .findbar').length,
    shortcuts: Boolean(document.querySelector('[role="dialog"][aria-label="Keyboard shortcuts"]')),
  };`);
  if (open.overlays || open.shortcuts) throw new Error(`${label} did not dismiss: ${JSON.stringify(open)}`);
}

async function waitForNovaMount() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      if (await execute("return Boolean(window.__TURING_RUNTIME__?.snapshot?.().fullShellReadyMs && document.querySelector('.stage.nova:not(.boot)') && document.documentElement.dataset.turingKeyboardReady === '1');")) return;
    } catch {
      // The document can still be transitioning while Servo finishes loading.
    }
    await sleep(250);
  }
  throw new Error("Nova JSX root did not mount in Servo");
}

async function waitForPlatform(platform) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      if (await execute(`return document.querySelector('.stage.nova')?.dataset.platform === ${JSON.stringify(platform)};`)) return;
    } catch {
      // Navigation can briefly leave the document unavailable.
    }
    await sleep(250);
  }
  throw new Error(`Nova platform ${platform} did not mount in Servo`);
}

try {
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;
  await waitForNovaMount();
  await execute(`window.__TURING_VERIFY_ERRORS__ = [];
    window.addEventListener('error', (event) => {
      window.__TURING_VERIFY_ERRORS__.push({
        type: 'error',
        message: event.message || '',
        filename: event.filename || '',
        lineno: event.lineno || 0,
        colno: event.colno || 0,
        error: event.error ? String(event.error.stack || event.error.message || event.error) : '',
      });
    });
    window.addEventListener('unhandledrejection', (event) => {
      window.__TURING_VERIFY_ERRORS__.push({
        type: 'unhandledrejection',
        reason: String(event.reason?.stack || event.reason?.message || event.reason || ''),
      });
    });
    return true;`);
  await execute(`const data = ${JSON.stringify(seededShellData)};
    window.__TURING_SHELL_DATA__ = data;
    window.__TURING_OBSERVABILITY__?.recordDataReload?.(data);
    window.dispatchEvent(new CustomEvent('turing:shell-data', { detail: data }));
    return true;`);
  await sleep(150);

  const viewport = await execute(`return {
    root: Boolean(document.querySelector('#root')),
    stage: Boolean(document.querySelector('.stage')),
    nova: Boolean(document.querySelector('.nova')),
    outerCanvas: Boolean(document.querySelector('.canvas, .holder, .zbar, .zexit')),
    platform: document.querySelector('.stage.nova')?.dataset.platform || null,
    shellTop: Math.round(document.querySelector('.stage.nova')?.getBoundingClientRect().top ?? -1),
    windowControls: [...document.querySelectorAll('.window-controls button')].map((button) => button.getAttribute('aria-label')),
    windowControlRects: [...document.querySelectorAll('.window-controls button')].map((button) => {
      const rect = button.getBoundingClientRect();
      return {
        label: button.getAttribute('aria-label'),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    }),
    windowsControlsRight: Math.round(document.querySelector('.window-controls.windows')?.getBoundingClientRect().right ?? -1),
    windowsControlsLeft: Math.round(document.querySelector('.window-controls.windows')?.getBoundingClientRect().left ?? -1),
    actionsRight: Math.round(document.querySelector('.acts')?.getBoundingClientRect().right ?? -1),
    navLeft: Math.round(document.querySelector('.nav')?.getBoundingClientRect().left ?? -1),
    runtime: window.__TURING_RUNTIME__ ? window.__TURING_RUNTIME__.snapshot() : null,
    shellApi: window.__TURING_SHELL_API__ ? {
      version: window.__TURING_SHELL_API__.version,
      frozen: Object.isFrozen(window.__TURING_SHELL_API__),
      hasNavigate: typeof window.__TURING_SHELL_API__.navigation?.navigate === 'function',
      hasTabs: typeof window.__TURING_SHELL_API__.tabs?.create === 'function',
      hasWindow: typeof window.__TURING_SHELL_API__.window?.toggleMaximize === 'function',
      snapshotVersion: window.__TURING_SHELL_API__.snapshot?.().version,
    } : null,
    viewport: [window.innerWidth, window.innerHeight],
  };`);
  if (!viewport.root || !viewport.stage || !viewport.nova || viewport.outerCanvas
    || viewport.platform !== "windows"
    || viewport.shellTop !== 0
    || viewport.windowControls.join(",") !== "Minimize window,Maximize window,Close window"
    || viewport.windowControlRects.some((rect) => rect.width !== 28 || rect.height !== 28)
    || viewport.windowsControlsRight < viewport.viewport[0] - 12
    || viewport.actionsRight >= viewport.windowsControlsLeft
    || !viewport.runtime || !viewport.runtime.mounted
    || viewport.runtime.authoring !== "canonical-nova-jsx"
    || viewport.runtime.renderer !== "preact-compat-on-servo-development"
    || !/^[A-F0-9]{64}$/.test(viewport.runtime.sourceSha256)
    || viewport.runtime.sourceSha256 !== viewport.runtime.tokensSha256
    || !viewport.shellApi
    || viewport.shellApi.version !== 1
    || viewport.shellApi.frozen !== true
    || viewport.shellApi.hasNavigate !== true
    || viewport.shellApi.hasTabs !== true
    || viewport.shellApi.hasWindow !== true
    || viewport.shellApi.snapshotVersion !== 1) {
    throw new Error(`Nova viewport assertion failed: ${JSON.stringify(viewport)}`);
  }

  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'f', code: 'KeyF', keyCode: 70, which: 70,
    ctrlKey: true, bubbles: true, cancelable: true,
  }));`);
  try {
    await waitForSelector(".findbar input", "Find bar");
  } catch {
    const debug = await execute(`return {
      fullShellReady: document.documentElement.dataset.turingFullShellReady || '',
      keyboardReady: document.documentElement.dataset.turingKeyboardReady || '',
      lastAppKey: document.documentElement.dataset.turingLastAppKey || '',
      lastShortcut: document.documentElement.dataset.turingLastShortcut || '',
      lastCommand: document.documentElement.dataset.turingLastCommand || '',
      recentCommands: window.__TURING_ENGINE__?.snapshot?.().commands.slice(-4) || [],
      verifyErrors: window.__TURING_VERIFY_ERRORS__ || [],
      body: document.body.innerText.slice(0, 500),
      overlays: [...document.querySelectorAll('.ovl, .sidep, .pop, .tabsrch, .findbar, .cmd')].map((node) => node.className),
      activeElement: document.activeElement ? {
        tag: document.activeElement.tagName,
        className: document.activeElement.className,
      } : null,
    };`);
    throw new Error(`Find bar was not opened by Ctrl+F: ${JSON.stringify(debug)}`);
  }
  await execute(`const input = document.querySelector('.findbar input');
    input.focus();
    input.value = 'Nova';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  const findInitial = await execute(`return {
    status: document.querySelector('.findbar .fb-n')?.textContent || '',
    marks: document.querySelectorAll('mark.fx').length,
    activeMarks: document.querySelectorAll('mark.fx.on').length,
  };`);
  if (!/^1\/[1-9]\d*\+?$/.test(findInitial.status)
    || findInitial.marks < 1
    || findInitial.activeMarks !== 1) {
    throw new Error(`Find bar did not highlight rendered page text: ${JSON.stringify(findInitial)}`);
  }
  await execute(`const input = document.querySelector('.findbar input');
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true,
    }));
    return true;`);
  await sleep(200);
  const findNext = await execute("return document.querySelector('.findbar .fb-n')?.textContent || '';");
  const findTotal = Number(String(findInitial.status).split("/")[1]?.replace("+", "") || 0);
  if (findTotal > 1 && !/^2\/[2-9]\d*\+?$/.test(findNext)) {
    throw new Error(`Find bar did not advance to the next match: ${findNext}`);
  }
  if (findTotal === 1 && findNext !== "1/1") {
    throw new Error(`Find bar single-match status changed unexpectedly: ${findNext}`);
  }
  await clickSelector(".findbar button[title^='Close']", "find close control");

  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'l', code: 'KeyL', keyCode: 76, which: 76,
    ctrlKey: true, altKey: true, bubbles: true, cancelable: true,
  }));`);
  await sleep(250);
  const hintsInitial = await execute(`return {
    count: document.querySelectorAll('.hint').length,
    labels: [...document.querySelectorAll('.hint')].slice(0, 8).map((hint) => hint.textContent.trim()),
  };`);
  if (hintsInitial.count < 8 || hintsInitial.labels.some((label) => !/^[asdfghjkl]+$/.test(label))) {
    throw new Error(`Link hints did not render stable keyboard labels: ${JSON.stringify(hintsInitial)}`);
  }
  const firstHintPrefix = hintsInitial.labels[0]?.slice(0, 1) || "";
  if (hintsInitial.labels[0]?.length > 1) {
    await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: ${JSON.stringify(firstHintPrefix)}, code: 'Key' + ${JSON.stringify(firstHintPrefix.toUpperCase())},
      bubbles: true, cancelable: true,
    }));`);
    await sleep(200);
    const hintsFiltered = await execute(`return {
      count: document.querySelectorAll('.hint').length,
      labels: [...document.querySelectorAll('.hint')].map((hint) => hint.textContent.trim()).slice(0, 16),
    };`);
    if (!hintsFiltered.count
      || hintsFiltered.count >= hintsInitial.count
      || hintsFiltered.labels.some((label) => !label.startsWith(firstHintPrefix))) {
      throw new Error(`Link hints did not filter by typed prefix: ${JSON.stringify(hintsFiltered)}`);
    }
  }
  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', code: 'Escape', keyCode: 27, which: 27,
    bubbles: true, cancelable: true,
  }));`);
  await sleep(200);
  const hintsClosed = await execute("return document.querySelectorAll('.hintlayer').length;");
  if (hintsClosed !== 0) throw new Error("Link hints overlay did not close with Escape");

  await openCommandPalette("command palette input");
  const paletteInitial = await execute(`return {
    commandRows: document.querySelectorAll('.cmd-it').length,
    quickActions: [...document.querySelectorAll('.cmd-quick .qa')].map((button) => button.textContent.trim()),
    groups: [...document.querySelectorAll('.cmd-grp')].map((node) => node.textContent.trim()),
    footer: document.querySelector('.cmd-foot')?.textContent || '',
    detailTitle: document.querySelector('.cmd-detail .cd-t')?.textContent || '',
  };`);
  if (paletteInitial.commandRows < 12
    || paletteInitial.quickActions.join("|") !== "New tab|Copy link|Reader|Split|Zen"
    || !paletteInitial.groups.some((group) => group.includes("Recents"))
    || !paletteInitial.groups.some((group) => group.includes("Top sites"))
    || !paletteInitial.footer.includes("Nova")
    || !paletteInitial.footer.includes("tabs")
    || !paletteInitial.footer.includes("Shield")
    || !paletteInitial.footer.includes("Actions")
    || !paletteInitial.detailTitle) {
    throw new Error(`Command palette extracted component did not render expected shell data: ${JSON.stringify(paletteInitial)}`);
  }
  await execute(`const input = document.querySelector('.cmd-in input');
    input.focus();
    input.value = 'example.com';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  await execute(`window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
      bubbles: true, cancelable: true,
    }));`);
  await sleep(700);

  await navigateFromActiveTab("developer.mozilla.org");
  const afterSecondNavigation = await activeTabText();
  if (!afterSecondNavigation.includes("developer.mozilla.org")) {
    throw new Error(`Second navigation did not update the active tab: ${afterSecondNavigation}`);
  }
  await clickTitle("Back", "back control");
  const afterBack = await activeTabText();
  if (!afterBack.includes("example.com")) {
    throw new Error(`Back did not restore the previous active-tab URL: ${afterBack}`);
  }
  await clickTitle("Forward", "forward control");
  const afterForward = await activeTabText();
  if (!afterForward.includes("developer.mozilla.org")) {
    throw new Error(`Forward did not restore the next active-tab URL: ${afterForward}`);
  }
  const beforeReloadCommands = await execute("return window.__TURING_ENGINE__.snapshot().commands.length;");
  await clickTitle("Reload page", "reload control");
  const reloadState = await execute(`const snapshot = window.__TURING_ENGINE__.snapshot();
    const commands = snapshot.commands.slice(${beforeReloadCommands});
    return {
      lastType: snapshot.commands[snapshot.commands.length - 1]?.type || null,
      delta: snapshot.commands.length - ${beforeReloadCommands},
      types: commands.map((command) => command.type),
      loading: Boolean(document.querySelector('.ttab.on .tspin')),
      activeStatus: window.__TURING_SHELL_API__?.snapshot?.().shell?.activeTab?.status || null,
    };`);
  if (!reloadState.types.includes("navigation.reload")
    || reloadState.delta < 1
    || !["loading", "complete", "error"].includes(reloadState.activeStatus)) {
    throw new Error(`Reload did not dispatch and preserve an honest active-tab load state: ${JSON.stringify(reloadState)}`);
  }

  // Exercise the major shell surfaces through their rendered controls. These
  // are deliberately DOM interactions, not direct adapter calls.
  await clickSelector("button.newtab", "new-tab control");
  await clickSelector("button.avatar", "profile control");
  await clickText("button.mitem", "History", "history menu item");
  await assertPageText("History", "history page");
  const historyBefore = await execute("return { count: document.querySelectorAll('.hrow').length, first: document.querySelector('.hrow')?.dataset.url || '' };");
  await clickSelector(".hrow .del", "history remove control");
  const historyAfter = await execute("return { count: document.querySelectorAll('.hrow').length, first: document.querySelector('.hrow')?.dataset.url || '' };");
  if (historyAfter.count !== historyBefore.count || historyAfter.first === historyBefore.first) {
    throw new Error(`History removal did not update state: ${JSON.stringify(historyBefore)} -> ${JSON.stringify(historyAfter)}`);
  }
  await clickSelector("button.avatar", "profile control after history");
  await clickText("button.mitem", "Downloads", "downloads menu item");
  await assertPageText("Downloads", "downloads page");
  const downloadsInitial = await execute(`return {
    hasSearch: Boolean(document.querySelector('.hsearch input[placeholder="Search downloads"]')),
    rowCount: document.querySelectorAll('.dl-row').length,
    footer: document.querySelector('.tfoot')?.textContent || '',
  };`);
  if (!downloadsInitial.hasSearch || downloadsInitial.rowCount < 1 || !downloadsInitial.footer.includes("visible after filters")) {
    throw new Error(`Downloads search/filter/virtual surface was not rendered: ${JSON.stringify(downloadsInitial)}`);
  }
  await execute(`const input = document.querySelector('.hsearch input[placeholder="Search downloads"]');
    input.focus();
    input.value = 'zip';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  await clickText("button.chip", "Active", "downloads active filter");
  const downloadsFiltered = await execute(`const body = document.body.innerText;
    return {
      body: body.slice(0, 900),
      rows: [...document.querySelectorAll('.dl-row')].map((row) => row.innerText),
      renderedRows: document.querySelectorAll('.dl-row').length,
      hasSiteZip: body.includes('site-photos-jul.zip'),
      hasDesignZip: body.includes('design-tokens.zip'),
      hidesPdf: !body.includes('thorbis-quote-1042.pdf'),
      chip: [...document.querySelectorAll('.chip.on')].map((button) => button.textContent.trim()).join(','),
    };`);
  if (!downloadsFiltered.hasSiteZip
    || !downloadsFiltered.hasDesignZip
    || !downloadsFiltered.hidesPdf
    || downloadsFiltered.renderedRows !== 2
    || downloadsFiltered.chip !== "Active") {
    throw new Error(`Downloads filtering did not produce the expected active zip rows: ${JSON.stringify(downloadsFiltered)}`);
  }
  await clickSelector("button.avatar", "profile control after downloads");
  await clickText("button.mitem", "Extensions", "extensions menu item");
  await assertPageText("Extensions", "extensions page");
  await clickSelector("button.avatar", "profile control after extensions");
  await clickText("button.mitem", "Settings", "settings menu item");
  await assertPageText("Settings", "settings page");
  const settingsInput = await execute("return Boolean(document.querySelector('.pnav-search input'));");
  if (!settingsInput) throw new Error("Settings search input was not rendered");
  await execute(`const input = document.querySelector('.pnav-search input');
    input.focus();
    input.value = 'appearance';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  await clickText("a", "Appearance", "appearance settings navigation");
  const settingBefore = await execute("return document.querySelector('.sw')?.className || '';");
  await clickSelector(".sw", "settings switch");
  const settingAfter = await execute("return document.querySelector('.sw')?.className || '';");
  if (settingAfter === settingBefore) {
    throw new Error(`Settings switch did not update state: ${settingBefore} -> ${settingAfter}`);
  }
  await clickText("button", "Left", "left tab-position control");
  await runCommand("Search all tabs");
  await execute(`const input = document.querySelector('.tabsrch .ts-in input');
    if (!input) throw new Error('Tab search input was not rendered');
    input.focus();
    input.value = 'youtube';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  const tabSearch = await execute(`const rows = [...document.querySelectorAll('.tabsrch .ts-row')].map((row) => row.innerText);
    return {
      countText: document.querySelector('.tabsrch .ts-c')?.textContent || '',
      rows,
      rowCount: rows.length,
      hasYoutube: rows.some((row) => row.toLowerCase().includes('youtube')),
      hidesLinear: rows.every((row) => !row.toLowerCase().includes('linear')),
    };`);
  if (!tabSearch.hasYoutube || !tabSearch.hidesLinear || tabSearch.rowCount < 1 || !tabSearch.countText.includes("/")) {
    throw new Error(`Tab search filtering did not produce expected rows: ${JSON.stringify(tabSearch)}`);
  }
  await dismissOverlay("tab search dialog");

  // Exercise the secondary product surfaces through the same command palette
  // a user uses, keeping the route matrix on the rendered application shell.
  await runCommand("Agent Mode");
  await assertPageText("Agent Mode", "agent mode page");
  await runCommand("Research Canvas");
  await assertBodyText("Research Canvas", "research canvas surface");
  await runCommand("Time Machine");
  await assertPageText("Time Machine", "time machine page");
  await runCommand("Resource Truth Center");
  await assertPageText("Resources", "resource truth center page");
  await runCommand("Import from another browser");
  await assertPageText("Move in · move out", "migration page");
  await runCommand("Agents");
  await assertPageText("Agents", "agents page");
  await runCommand("Workspace & export");
  await assertPageText("Workspace & export", "workspace export settings");

  await clickSelector("button.vnew-top", "return to new-tab shell");
  await runCommand("Reading list");
  await assertBodyText("Reading list", "reading list panel");
  const readingInitial = await execute(`return {
    hasFilter: Boolean(document.querySelector('.sidep-s input[placeholder="Filter"]')),
    rows: document.querySelectorAll('.rdl-row').length,
    body: document.body.innerText.slice(0, 900),
  };`);
  if (!readingInitial.hasFilter || readingInitial.rows < 1) {
    throw new Error(`Reading list filter surface was not rendered: ${JSON.stringify(readingInitial)}`);
  }
  await execute(`const input = document.querySelector('.sidep-s input[placeholder="Filter"]');
    input.focus();
    input.value = 'keyboard';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return input.value;`);
  await sleep(250);
  const readingFiltered = await execute(`const body = document.body.innerText;
    const rows = [...document.querySelectorAll('.sidep .rdl-row')].map((row) => row.innerText);
    return {
      rows,
      rowCount: rows.length,
      hasKeyboard: rows.some((row) => row.includes('Designing for keyboard-first users')),
      hidesContext: rows.every((row) => !row.includes('The cost of context switching')),
      body: body.slice(0, 900),
    };`);
  if (!readingFiltered.hasKeyboard || !readingFiltered.hidesContext || readingFiltered.rowCount !== 1) {
    throw new Error(`Reading list filtering did not produce the expected row: ${JSON.stringify(readingFiltered)}`);
  }
  await dismissOverlay("reading list panel");
  await runCommand("Project notes");
  await assertBodyText("Project notes", "project notes panel");
  await dismissOverlay("project notes panel");
  await runCommand("Task manager");
  await assertBodyText("Task manager", "task manager dialog");
  await dismissOverlay("task manager dialog");
  await runCommand("Capture");
  await assertBodyText("Capture", "capture dialog");
  await dismissOverlay("capture dialog");
  await runCommand("Focus session");
  await assertBodyText("Focus session", "focus session dialog");
  await dismissOverlay("focus session dialog");
  await runCommand("Site controls");
  await assertBodyText("Site controls", "site controls popover");
  await dismissOverlay("site controls popover");
  await runCommand("Keyboard shortcuts");
  await assertBodyText("Keyboard shortcuts", "keyboard shortcuts dialog");
  await dismissOverlay("keyboard shortcuts dialog");
  await runCommand("Developer");
  await assertPageText("Developer", "developer settings page");
  const lockedDeveloperTests = await execute(`const body = document.body.innerText;
    return {
      locked: body.includes('Developer-only access') && body.includes('locked'),
      hidesCatalogItems: !body.includes('240 real website tab contexts') && !body.includes('Shell command and platform contracts'),
      body: body.slice(0, 900),
    };`);
  if (!lockedDeveloperTests.locked || !lockedDeveloperTests.hidesCatalogItems) {
    throw new Error(`Developer test catalog lock assertion failed: ${JSON.stringify(lockedDeveloperTests)}`);
  }
  await clickSelector(".sw", "developer mode switch");
  await sleep(300);
  const developerTests = await execute(`const body = document.body.innerText;
    return {
      summary: body.includes('3/3 passed'),
      latestRun: body.includes('Latest test run'),
      performance: body.includes('performance'),
      security: body.includes('security'),
      ui: body.includes('ui'),
      contracts: body.includes('Shell command and platform contracts'),
      commands: body.includes('Command palette, sidebar, and pane models'),
      realTabs240: body.includes('240 real website tab contexts'),
      realTabBadges: body.includes('240 contexts')
        && body.includes('240/240 ok')
        && body.includes('p95 925ms')
        && body.includes('total 120s')
        && body.includes('profile fast'),
      passedStatus: body.includes('passed - 123ms') && body.includes('passed - 78ms'),
      realTabsStatus: body.includes('passed - 119794ms'),
      locked: body.includes('Developer-only access'),
      body: body.slice(0, 1500),
    };`);
  if (!developerTests.summary
    || !developerTests.latestRun
    || !developerTests.performance
    || !developerTests.security
    || !developerTests.ui
    || !developerTests.contracts
    || !developerTests.commands
    || !developerTests.realTabs240
    || !developerTests.realTabBadges
    || !developerTests.passedStatus
    || !developerTests.realTabsStatus
    || developerTests.locked) {
    throw new Error(`Developer test catalog visible assertion failed: ${JSON.stringify(developerTests)}`);
  }
  const beforeDeveloperRunActions = await execute("return window.__TURING_ENGINE__.snapshot().commands.length;");
  await clickTextExact("button.hclear", "Run all", "developer run-all button");
  await clickTextExact("button.hclear", "Run category", "developer run-category button");
  await clickTextExact("button.hclear", "Run", "developer single-test run button");
  const developerRunActions = await execute(`const before = ${beforeDeveloperRunActions};
    const snapshot = window.__TURING_ENGINE__.snapshot();
    const retained = snapshot.commands.slice(-16);
    const commands = retained
      .map((command) => command.type)
      .filter((type) => type.startsWith('tests.'));
    return {
      commands,
      rejectedCommands: snapshot.rejectedCommands,
      recentTypes: retained.map((command) => command.type),
      labels: [...document.querySelectorAll('button.hclear')].map((button) => button.textContent.trim()).slice(0, 80),
      errors: window.__TURING_VERIFY_ERRORS__ || [],
    };`);
  if (developerRunActions.commands.join(",") !== "tests.run-all,tests.run-category,tests.run") {
    throw new Error(`Developer test run actions did not dispatch typed commands: ${JSON.stringify(developerRunActions)}`);
  }
  await navigateFromActiveTab("example.com/browser-actions");
  await runCommand("Hard reload");
  await runCommand("Copy as cURL");
  await runCommand("Clear cookies & site data");
  await runCommand("Open private tab");
  const browserActions = await execute(`const snapshot = window.__TURING_ENGINE__.snapshot();
    const renderedTabs = [...document.querySelectorAll('.ttab[data-id], .vtab[data-id]')];
    return {
      types: snapshot.commands.map((command) => command.type),
      activeText: document.querySelector('.ttab.on, .vtab.on')?.innerText || '',
      activePrivate: (document.querySelector('.ttab.on, .vtab.on')?.innerText || '').includes('Private Tab'),
      privateTabCount: renderedTabs
        .filter((tab) => tab.innerText.includes('Private Tab')).length,
    };`);
  for (const required of ["navigation.hard-reload", "navigation.copy-curl", "site.clear-data", "tabs.private.create"]) {
    if (!browserActions.types.includes(required)) {
      throw new Error(`Browser action command ${required} was not dispatched: ${JSON.stringify(browserActions)}`);
    }
  }
  if (!browserActions.activePrivate || browserActions.privateTabCount < 1) {
    throw new Error(`Private tab command did not activate a private tab: ${JSON.stringify(browserActions)}`);
  }
  await runCommand("DevTools");
  await assertBodyText("Elements", "DevTools elements panel");
  await dismissOverlay("DevTools panel");
  await clickTitle("sidebar", "sidebar control");
  await clickSelector("button.site", "toolbar address control");
  await clickText("button.qa", "Reader", "reader command");
  await clickSelector("button.site", "toolbar address control");
  await clickText("button.qa", "Split", "split command");
  await clickTitle("Ask Nova", "Ask Nova control");
  await execute(`if (!document.querySelector('.ai-htitle')) throw new Error('Ask Nova panel was not rendered');`);
  await clickSelector("button.ai-hbtn[title^='Close']", "Ask Nova close control");
  await clickSelector(".vtab.on button.xc", "active-tab close control");
  await sleep(450);

  const rejected = await execute(`const before = window.__TURING_ENGINE__.snapshot();
    const unknown = window.__TURING_ENGINE__.dispatch({
      version: 1, type: 'unknown.command', payload: {},
    });
    const oversized = window.__TURING_ENGINE__.dispatch({
      version: 1, type: 'tabs.create', payload: { value: 'x'.repeat(65537) },
    });
    const after = window.__TURING_ENGINE__.snapshot();
    return {
      unknown,
      oversized,
      commandDelta: after.commands.length - before.commands.length,
      rejectedDelta: after.rejectedCommands - before.rejectedCommands,
    };`);
  if (rejected.unknown !== false || rejected.oversized !== false
    || rejected.commandDelta !== 0 || rejected.rejectedDelta !== 2) {
    throw new Error(`Adapter rejection assertion failed: ${JSON.stringify(rejected)}`);
  }

  const snapshot = await execute("return window.__TURING_ENGINE__.snapshot();");
  const types = snapshot.commands.map((command) => command.type);
  for (const required of [
    "ui.control.click",
    "ui.control.input",
    "ui.control.change",
    "navigation.navigate",
    "navigation.hard-reload",
    "navigation.copy-curl",
    "site.clear-data",
    "tabs.create",
    "tabs.private.create",
    "shell.sidebar.toggle",
    "shell.view.open",
    "view.reader.toggle",
    "view.split.toggle",
    "settings.toggle",
    "tabs.close.request",
  ]) {
    if (!types.includes(required)) {
      throw new Error(`Missing engine command ${required}: ${JSON.stringify(types)}`);
    }
  }

  await request(`/session/${sessionId}/url`, {
    method: "POST",
    body: JSON.stringify({ url: stressPageUrl.href }),
  });
  await waitForPlatform("windows");
  const stressTabs = await execute(`const root = document.querySelector('.stage.nova');
    const runtime = window.__TURING_RUNTIME__?.snapshot?.() || null;
    return {
      tabCount: Number(root?.dataset.tabCount || 0),
      visibleTabCount: Number(root?.dataset.visibleTabCount || 0),
      renderedTabChips: document.querySelectorAll('.ttab[data-id]').length,
      overflowText: document.querySelector('.ovf .mono')?.textContent || '',
      shellTop: Math.round(root?.getBoundingClientRect().top ?? -1),
      shellReadyMs: runtime?.shellReadyMs ?? null,
      runtimeTabCount: runtime?.tabCount ?? 0,
      runtimeVisibleTabCount: runtime?.visibleTabCount ?? 0,
    };`);
  if (stressTabs.tabCount !== 240
    || stressTabs.visibleTabCount > 64
    || stressTabs.renderedTabChips > 72
    || Number(stressTabs.overflowText || 0) < 150
    || stressTabs.shellTop !== 0
    || !Number.isFinite(stressTabs.shellReadyMs)
    || stressTabs.runtimeTabCount !== 240
    || stressTabs.runtimeVisibleTabCount !== stressTabs.visibleTabCount) {
    throw new Error(`Stress tab startup assertion failed: ${JSON.stringify(stressTabs)}`);
  }

  await request(`/session/${sessionId}/url`, {
    method: "POST",
    body: JSON.stringify({ url: macosPageUrl.href }),
  });
  await waitForPlatform("macos");
  const macosChrome = await execute(`return {
    platform: document.querySelector('.stage.nova')?.dataset.platform || null,
    macControls: [...document.querySelectorAll('.window-controls.macos button')].map((button) => {
      const rect = button.getBoundingClientRect();
      return {
        label: button.getAttribute('aria-label'),
        left: Math.round(rect.left),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
    }),
    windowsControls: document.querySelectorAll('.window-controls.windows button').length,
    groupLeft: Math.round(document.querySelector('.window-controls.macos')?.getBoundingClientRect().left ?? -1),
    navLeft: Math.round(document.querySelector('.nav')?.getBoundingClientRect().left ?? -1),
    shellTop: Math.round(document.querySelector('.stage.nova')?.getBoundingClientRect().top ?? -1),
  };`);
  if (macosChrome.platform !== "macos"
    || macosChrome.shellTop !== 0
    || macosChrome.windowsControls !== 0
    || macosChrome.macControls.map((control) => control.label).join(",") !== "Close window,Minimize window,Maximize window"
    || macosChrome.macControls.some((control) => control.width !== 12 || control.height !== 12)
    || macosChrome.groupLeft !== 12
    || macosChrome.navLeft <= macosChrome.groupLeft + 60) {
    throw new Error(`macOS chrome assertion failed: ${JSON.stringify(macosChrome)}`);
  }
  console.log(`Servo verification passed: viewport=${viewport.viewport.join("x")} commands=${types.join(",")}`);
} finally {
  if (sessionId) {
    try {
      await request(`/session/${sessionId}`, { method: "DELETE" });
    } catch {
      // The browser may already be exiting during a failed verification.
    }
  }
  await terminateProcessTree(child, "Servo verification");
  await assertNoNewBrowserTestProcesses("Servo verification", processBaseline, { ownerPid: child.pid });
  await writeFile(distTestResultsPath, previousDistTestResults);
}
