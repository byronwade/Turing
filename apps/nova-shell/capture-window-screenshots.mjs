import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { request as httpRequest } from "node:http";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses, terminateProcessTree } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const root = resolve(here, "../..");
const html = resolve(here, "dist/index.html");
const outDir = resolve(root, "tmp-screenshots");
const port = Number(process.env.TURING_SERVO_WEBDRIVER_PORT || 7022);
const candidates = [
  process.env.TURING_SERVO,
  "C:\\ts\\servo\\target\\debug\\servoshell.exe",
  "C:\\ts\\servo\\target\\release\\servoshell.exe",
].filter(Boolean);
const servo = candidates.find((candidate) => existsSync(candidate));

if (!servo) throw new Error("Servo was not found; set TURING_SERVO to a servoshell executable");
if (!existsSync(html)) throw new Error("Nova shell is not built; run npm run check first");

const basePageUrl = new URL(pathToFileURL(html).href);
basePageUrl.searchParams.set("turing_engine_bridge", "1");

const processBaseline = await listBrowserTestProcesses();
const child = spawn(servo, [
  "--webdriver",
  String(port),
  "-z",
  "--no-native-titlebar",
  "--window-size",
  "1440x900",
  platformUrl("windows"),
], {
  cwd: here,
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: ["ignore", "pipe", "ignore"],
  windowsHide: true,
});
child.stdout.on("data", () => {});

let sessionId;

function platformUrl(platform) {
  const url = new URL(basePageUrl);
  url.searchParams.set("turing_platform", platform);
  const frame = arguments.length > 1 ? arguments[1] : "windowed";
  url.searchParams.set("turing_window_frame", frame);
  return url.href;
}

async function request(path, options = {}) {
  const requestBody = options.body || "";
  const result = await new Promise((resolveRequest, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        path,
        method: options.method || "GET",
        agent: false,
        headers: {
          "content-type": "application/json",
          ...(requestBody ? { "content-length": Buffer.byteLength(requestBody) } : {}),
        },
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { text += chunk; });
        response.on("end", () => resolveRequest({ statusCode: response.statusCode || 0, text }));
      },
    );
    req.on("error", (error) => reject(new Error(`Servo request ${path} failed: ${error.message}`)));
    req.end(requestBody);
  });
  let body;
  try {
    body = result.text ? JSON.parse(result.text) : {};
  } catch {
    throw new Error(`Servo returned non-JSON for ${path}: ${result.text.slice(0, 200)}`);
  }
  if (result.statusCode < 200 || result.statusCode >= 300 || body.value?.error) {
    throw new Error(`Servo WebDriver ${path} failed: ${result.text.slice(0, 500)}`);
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
    await sleep(250);
  }
  throw new Error("Servo WebDriver did not become ready");
}

async function execute(script) {
  return request(`/session/${sessionId}/execute/sync`, {
    method: "POST",
    body: JSON.stringify({ script, args: [] }),
  });
}

const sleep = (milliseconds) => new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds));

async function stopChild() {
  await terminateProcessTree(child, "window screenshot Servo");
}

async function waitForMount(platform, frame) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const mounted = await execute(`return Boolean(
      document.querySelector('.stage.nova')?.dataset.platform === ${JSON.stringify(platform)}
      && document.querySelector('.stage.nova')?.dataset.windowFrame === ${JSON.stringify(frame)}
      && window.__TURING_RUNTIME__?.snapshot?.().fullShellReadyMs
      && document.documentElement.dataset.turingKeyboardReady === '1'
    );`);
    if (mounted) return;
    await sleep(250);
  }
  throw new Error(`Nova ${platform} shell did not mount`);
}

async function capture(platform, frame = "windowed") {
  await request(`/session/${sessionId}/url`, {
    method: "POST",
    body: JSON.stringify({ url: platformUrl(platform, frame) }),
  });
  await waitForMount(platform, frame);
  await sleep(300);
  const image = await request(`/session/${sessionId}/screenshot`, { method: "GET" });
  const metrics = await execute(`return (function() {
  function rectFor(selector) {
    const node = document.querySelector(selector);
    return node ? rectForNode(node) : null;
  }
  function rectForNode(node) {
    const rect = node.getBoundingClientRect();
    return {
      left: Math.round(rect.left),
      top: Math.round(rect.top),
      right: Math.round(rect.right),
      bottom: Math.round(rect.bottom),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  }
  function controlMetrics(button) {
    const buttonRect = rectForNode(button);
    const glyph = button.querySelector('svg,span');
    const glyphRect = glyph ? rectForNode(glyph) : null;
    return {
      label: button.getAttribute('aria-label'),
      title: button.getAttribute('title'),
      className: button.className,
      rect: buttonRect,
      glyph: glyphRect,
      centerDelta: glyphRect ? {
        x: Number(((glyphRect.left + glyphRect.width / 2) - (buttonRect.left + buttonRect.width / 2)).toFixed(2)),
        y: Number(((glyphRect.top + glyphRect.height / 2) - (buttonRect.top + buttonRect.height / 2)).toFixed(2)),
      } : null,
      svg: Boolean(button.querySelector('svg')),
      dot: Boolean(button.querySelector('span')),
    };
  }
  return {
    platform: document.querySelector('.stage.nova')?.dataset.platform || null,
    requestedFrame: ${JSON.stringify(frame)},
    windowFrame: document.querySelector('.stage.nova')?.dataset.windowFrame || null,
    viewport: [window.innerWidth, window.innerHeight],
    bodyText: document.body.innerText.slice(0, 1200),
    shell: rectFor('.stage.nova'),
    shellStyle: (function() {
      const stage = document.querySelector('.stage.nova');
      const style = stage ? getComputedStyle(stage) : null;
      return style ? {
        borderTopLeftRadius: style.borderTopLeftRadius,
        borderTopRightRadius: style.borderTopRightRadius,
        borderBottomRightRadius: style.borderBottomRightRadius,
        borderBottomLeftRadius: style.borderBottomLeftRadius,
        boxShadow: style.boxShadow,
        overflow: style.overflow,
      } : null;
    })(),
    nav: rectFor('.nav'),
    actions: rectFor('.acts'),
    dragStrip: rectFor('.drag-strip'),
    dragRail: rectFor('.drag-rail'),
    tabStripDragRule: [...document.querySelectorAll('style')].some((node) => (
      node.textContent.includes('.ttabs{')
        && node.textContent.includes('.ttabs{position:relative')
        && node.textContent.includes('-webkit-app-region:drag')
    )),
    tabChipNoDragRule: [...document.querySelectorAll('style')].some((node) => (
      node.textContent.includes('.ttab{')
        && node.textContent.includes('.ttab{display:flex')
        && node.textContent.includes('-webkit-app-region:no-drag')
    )),
    controls: [...document.querySelectorAll('.window-controls button')].map((button) => controlMetrics(button)),
    iconButtons: [...document.querySelectorAll('.bar .ib,.bar .newtab,.bar .lockb,.bar .ttab .xc,.bar .aud')].map(function(button) {
      return controlMetrics(button);
    }),
    groups: [...document.querySelectorAll('.window-controls')].map((node) => ({
      className: node.className,
      rect: rectForNode(node),
    })),
    rootClasses: document.querySelector('.stage.nova')?.className || '',
  };
  })();`);
  const basename = `nova-window-${platform}-${frame}-${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}`;
  const pngPath = resolve(outDir, `${basename}.png`);
  const jsonPath = resolve(outDir, `${basename}.json`);
  await writeFile(pngPath, Buffer.from(image, "base64"));
  await writeFile(jsonPath, `${JSON.stringify(metrics, null, 2)}\n`);
  return { platform, pngPath, jsonPath, metrics };
}

function assertCenteredGlyphs(capture) {
  const controls = [
    ...(capture.metrics?.controls || []),
    ...(capture.metrics?.iconButtons || []),
  ];
  const offCenter = controls.filter((control) => control.centerDelta
    && (Math.abs(control.centerDelta.x) > 1 || Math.abs(control.centerDelta.y) > 1));
  if (offCenter.length > 0) {
    throw new Error(`${capture.platform} has off-center chrome icons: ${offCenter.map((control) => (
      `${control.className || control.label || "icon"} dx=${control.centerDelta.x} dy=${control.centerDelta.y}`
    )).join("; ")}`);
  }
}

function assertPlatformChromePlacement(capture) {
  const groups = capture.metrics?.groups || [];
  const controls = groups.find((group) => group.className.includes(capture.platform));
  const viewportWidth = capture.metrics?.viewport?.[0] || 0;
  if (!controls || !viewportWidth) {
    throw new Error(`${capture.platform} is missing measurable window controls`);
  }
  if (capture.platform === "windows" && controls.rect.right < viewportWidth - 12) {
    throw new Error(`windows controls are not on the right edge: right=${controls.rect.right} viewport=${viewportWidth}`);
  }
  if (capture.platform === "macos" && controls.rect.left > 16) {
    throw new Error(`macos controls are not on the left edge: left=${controls.rect.left}`);
  }
  if (!capture.metrics?.dragStrip || capture.metrics.dragStrip.height < 4) {
    throw new Error(`${capture.platform} is missing the top chrome drag strip`);
  }
  if (!capture.metrics?.dragRail || capture.metrics.dragRail.width < 12) {
    throw new Error(`${capture.platform} is missing the chrome drag rail`);
  }
  if (!capture.metrics?.tabStripDragRule) {
    throw new Error(`${capture.platform} tab strip empty lane must be draggable`);
  }
  if (!capture.metrics?.tabChipNoDragRule) {
    throw new Error(`${capture.platform} tab chips must remain normal click targets`);
  }
}

function numericRadius(value) {
  const match = /^(-?\d+(?:\.\d+)?)px/.exec(String(value || ""));
  return match ? Number(match[1]) : NaN;
}

function assertFrameStyle(capture) {
  const frame = capture.metrics?.windowFrame;
  const style = capture.metrics?.shellStyle;
  if (frame !== capture.metrics?.requestedFrame) {
    throw new Error(`${capture.platform} frame mismatch: requested=${capture.metrics?.requestedFrame} actual=${frame}`);
  }
  if (!style) {
    throw new Error(`${capture.platform} ${frame} is missing computed shell style metrics`);
  }
  const radii = [
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomRightRadius,
    style.borderBottomLeftRadius,
  ].map(numericRadius);
  if (frame === "windowed" && radii.some((radius) => !Number.isFinite(radius) || radius < 10)) {
    throw new Error(`${capture.platform} windowed shell is not visibly rounded: ${radii.join(",")}`);
  }
  if (frame === "maximized") {
    if (radii.some((radius) => !Number.isFinite(radius) || radius !== 0)) {
      throw new Error(`${capture.platform} maximized shell still has rounded corners: ${radii.join(",")}`);
    }
    if (style.boxShadow && style.boxShadow !== "none") {
      throw new Error(`${capture.platform} maximized shell still has a window shadow: ${style.boxShadow}`);
    }
  }
}

try {
  await mkdir(outDir, { recursive: true });
  await waitForServo();
  const session = await request("/session", {
    method: "POST",
    body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
  });
  sessionId = session.sessionId;
  const captures = [];
  captures.push(await capture("windows", "windowed"));
  captures.push(await capture("windows", "maximized"));
  captures.push(await capture("macos", "windowed"));
  captures.push(await capture("macos", "maximized"));
  captures.forEach(assertCenteredGlyphs);
  captures.forEach(assertPlatformChromePlacement);
  captures.forEach(assertFrameStyle);
  console.log(JSON.stringify(captures, null, 2));
} finally {
  if (sessionId) {
    try {
      await request(`/session/${sessionId}`, { method: "DELETE" });
    } catch {
      // The browser may already be exiting during a failed capture.
    }
  }
  await stopChild();
  await assertNoNewBrowserTestProcesses("window screenshot capture", processBaseline, { ownerPid: child.pid });
}
