import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoNewBrowserTestProcesses, listBrowserTestProcesses } from "./process-guard.mjs";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const root = resolve(here, "../..");
const outDir = resolve(root, "tmp-screenshots");
const argv = process.argv.slice(2);
const argValue = (name) => {
  const prefix = `${name}=`;
  return argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) || null;
};
const hasFlag = (name) => argv.includes(name);
const packagedRelease = hasFlag("--packaged-release") || Boolean(argValue("--package-dir"));
const platform = String(argValue("--platform") || process.env.TURING_NATIVE_PROOF_PLATFORM || "windows").toLowerCase();
const profile = String(argValue("--profile") || process.env.TURING_NATIVE_PROOF_PROFILE || (packagedRelease ? "release" : "debug")).toLowerCase();
const packageDir = argValue("--package-dir") ? resolve(root, argValue("--package-dir")) : resolve(root, `dist-desktop/${platform}/${profile}`);
const outputJsonPath = argValue("--output-json")
  ? resolve(root, argValue("--output-json"))
  : packagedRelease ? resolve(root, `dist-desktop/${platform}-${profile}-runtime-smoke.json`) : null;
const proofUrl = process.env.TURING_NATIVE_PROOF_URL || "https://linear.app/nova/team";
const timeoutMs = Math.max(15000, Number(process.env.TURING_NATIVE_PROOF_TIMEOUT_MS || 45000));
const navigationStepTimeoutMs = Math.max(15000, Number(process.env.TURING_NATIVE_NAVIGATION_STEP_TIMEOUT_MS || 45000));
const captureDelayMs = Math.max(0, Number(process.env.TURING_NATIVE_PROOF_CAPTURE_DELAY_MS || 7000));
const earlyCaptureSettleMs = Math.max(0, Number(process.env.TURING_NATIVE_EARLY_CAPTURE_SETTLE_MS || 80));
const bootSurfaceAttachBudgetMs = Math.max(1, Number(process.env.TURING_NATIVE_BOOT_ATTACH_BUDGET_MS || 10));
const maxNativeProcessTree = Math.max(3, Number(process.env.TURING_NATIVE_PROOF_MAX_PROCESS_TREE || 16));
const navigationProof = hasFlag("--navigation");
const navigationUrls = [
  "https://example.com/native-alpha",
  "https://example.com/native-beta",
];

if (process.platform !== "win32") {
  throw new Error("native host proof currently captures Windows windows only");
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
}

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}

function resolveFromRootOrPackage(value, fallbackPackageDir = packageDir) {
  const text = String(value || "");
  if (!text) return null;
  if (isAbsolute(text)) return text;
  const normalized = text.replaceAll("\\", "/");
  if (normalized.startsWith("dist-desktop/") || normalized.startsWith("target/")) return resolve(root, text);
  return resolve(fallbackPackageDir, text);
}

function run(command, args, options = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      ...options,
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolvePromise({ stdout, stderr });
        return;
      }
      reject(new Error(`${command} ${args.join(" ")} failed code=${code} signal=${signal}\n${stdout}\n${stderr}`));
    });
  });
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
          reject(new Error("could not allocate a local WebDriver port"));
          return;
        }
        resolvePromise(address.port);
      });
    });
  });
}

async function webdriverRequest(port, path, options = {}) {
  const body = options.body || "";
  const timeout = options.timeoutMs || 30000;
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
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { text += chunk; });
        res.on("end", () => resolvePromise({ statusCode: res.statusCode || 0, text }));
      },
    );
    req.setTimeout(timeout, () => req.destroy(new Error(`WebDriver ${path} timed out`)));
    req.on("error", reject);
    req.end(body);
  });
  let parsed;
  try {
    parsed = response.text ? JSON.parse(response.text) : {};
  } catch {
    throw new Error(`WebDriver returned non-JSON for ${path}: ${response.text.slice(0, 200)}`);
  }
  if (response.statusCode < 200 || response.statusCode >= 300 || parsed.value?.error) {
    throw new Error(`WebDriver ${path} failed: ${response.text.slice(0, 500)}`);
  }
  return parsed.value;
}

async function waitForWebDriver(port) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const status = await webdriverRequest(port, "/status", { timeoutMs: 1500 });
      if (status.ready) return;
    } catch {
      // Servo needs time to bind WebDriver after the native host starts it.
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 250));
  }
  throw new Error("native shell WebDriver did not become ready");
}

async function webdriverExecute(port, sessionId, script) {
  return webdriverRequest(port, `/session/${sessionId}/execute/sync`, {
    method: "POST",
    body: JSON.stringify({ script, args: [] }),
  });
}

async function powershell(script, timeout = 15000) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script,
    ], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`PowerShell timed out after ${timeout}ms`));
    }, timeout);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolvePromise(stdout);
      else reject(new Error(`PowerShell failed code=${code}\n${stdout}\n${stderr}`));
    });
  });
}

async function processTree(rootPid) {
  const script = `
$rootPid = ${Number(rootPid)}
$filter = "ProcessId = $rootPid OR ParentProcessId = $rootPid"
Get-CimInstance Win32_Process -Filter $filter |
  Select-Object ProcessId, ParentProcessId, Name, CommandLine |
  ConvertTo-Json -Depth 4
`;
  const text = (await powershell(script, 5000)).trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

async function captureWindow(processId, overlayProcessIds, outputPath, settleMs = 600, options = {}) {
  const escaped = outputPath.replace(/'/g, "''");
  const overlays = options.showOverlays === false ? [] : (overlayProcessIds || []);
  const overlayList = [processId, ...overlays]
    .map((id) => Number(id))
    .filter((id, index, values) => Number.isFinite(id) && values.indexOf(id) === index)
    .join(",");
  const script = `
$targetPid = ${Number(processId)}
$raisePids = @(${overlayList})
$path = '${escaped}'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class TuringNativeProof {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, UInt32 uFlags);
}
"@
function Wait-MainWindow([int]$targetProcessId) {
  for ($i = 0; $i -lt 80; $i++) {
    $process = Get-Process -Id $targetProcessId -ErrorAction SilentlyContinue
    if ($process -and $process.MainWindowHandle -ne [IntPtr]::Zero) { return $process }
    Start-Sleep -Milliseconds 100
  }
  return $null
}
$handles = @()
foreach ($raiseProcessId in $raisePids) {
  $process = Wait-MainWindow $raiseProcessId
  if ($process) { $handles += $process.MainWindowHandle }
}
$p = Wait-MainWindow $targetPid
if (-not $p) { throw "main window handle was not available" }
$SWP_NOSIZE = 0x0001
$SWP_NOMOVE = 0x0002
$SWP_SHOWWINDOW = 0x0040
$HWND_TOPMOST = [IntPtr](-1)
$HWND_NOTOPMOST = [IntPtr](-2)
foreach ($handle in $handles) {
  [TuringNativeProof]::ShowWindow($handle, 5) | Out-Null
  [TuringNativeProof]::SetWindowPos($handle, $HWND_TOPMOST, 0, 0, 0, 0, $SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW) | Out-Null
}
foreach ($handle in $handles) {
  [TuringNativeProof]::SetWindowPos($handle, $HWND_NOTOPMOST, 0, 0, 0, 0, $SWP_NOMOVE -bor $SWP_NOSIZE -bor $SWP_SHOWWINDOW) | Out-Null
  [TuringNativeProof]::SetForegroundWindow($handle) | Out-Null
}
Start-Sleep -Milliseconds ${Number(settleMs)}
$rect = New-Object TuringNativeProof+RECT
[TuringNativeProof]::GetWindowRect($p.MainWindowHandle, [ref]$rect) | Out-Null
$width = [Math]::Max(1, $rect.Right - $rect.Left)
$height = [Math]::Max(1, $rect.Bottom - $rect.Top)
$bitmap = New-Object System.Drawing.Bitmap $width, $height
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
$graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
$bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
$graphics.Dispose()
$bitmap.Dispose()
@{
  processId = $targetPid
  left = $rect.Left
  top = $rect.Top
  width = $width
  height = $height
  path = $path
  raisedHandles = $handles.Count
} | ConvertTo-Json -Compress
`;
  return JSON.parse(await powershell(script, 20000));
}

async function analyzeCapturedPaint(imagePath) {
  const escaped = imagePath.replace(/'/g, "''");
  const script = `
$path = '${escaped}'
Add-Type -AssemblyName System.Drawing
$bitmap = [System.Drawing.Bitmap]::FromFile($path)
try {
  $width = $bitmap.Width
  $height = $bitmap.Height
  $contentTop = [Math]::Min($height - 1, 72)
  $sampleX = 72
  $sampleY = 48
  $samples = 0
  $contentSamples = 0
  $dark = 0
  $light = 0
  $topDark = 0
  $topLight = 0
  $topSamples = 0
  $topMinLum = 255
  $topMaxLum = 0
  $topSumLum = 0
  $minLum = 255
  $maxLum = 0
  $sumLum = 0
  $colors = @{}
  $topColors = @{}
  for ($yi = 0; $yi -lt $sampleY; $yi++) {
    $y = [Math]::Min($height - 1, [Math]::Floor(($yi + 0.5) * $height / $sampleY))
    for ($xi = 0; $xi -lt $sampleX; $xi++) {
      $x = [Math]::Min($width - 1, [Math]::Floor(($xi + 0.5) * $width / $sampleX))
      $pixel = $bitmap.GetPixel($x, $y)
      $lum = [Math]::Round(($pixel.R * 0.2126) + ($pixel.G * 0.7152) + ($pixel.B * 0.0722), 2)
      $samples += 1
      if ($y -lt 54) {
        $topSamples += 1
        if ($lum -lt 96) { $topDark += 1 }
        if ($lum -gt 240) { $topLight += 1 }
        if ($lum -lt $topMinLum) { $topMinLum = $lum }
        if ($lum -gt $topMaxLum) { $topMaxLum = $lum }
        $topSumLum += $lum
        $tr = [int][Math]::Floor($pixel.R / 16)
        $tg = [int][Math]::Floor($pixel.G / 16)
        $tb = [int][Math]::Floor($pixel.B / 16)
        $topKey = "{0:X1}{1:X1}{2:X1}" -f $tr, $tg, $tb
        $topColors[$topKey] = $true
      }
      if ($y -ge $contentTop) {
        $contentSamples += 1
        if ($lum -lt 16) { $dark += 1 }
        if ($lum -gt 240) { $light += 1 }
        if ($lum -lt $minLum) { $minLum = $lum }
        if ($lum -gt $maxLum) { $maxLum = $lum }
        $sumLum += $lum
        $r = [int][Math]::Floor($pixel.R / 16)
        $g = [int][Math]::Floor($pixel.G / 16)
        $b = [int][Math]::Floor($pixel.B / 16)
        $key = "{0:X1}{1:X1}{2:X1}" -f $r, $g, $b
        $colors[$key] = $true
      }
    }
  }
  $contentMean = if ($contentSamples -gt 0) { [Math]::Round($sumLum / $contentSamples, 2) } else { 0 }
  $topMean = if ($topSamples -gt 0) { [Math]::Round($topSumLum / $topSamples, 2) } else { 0 }
  @{
    width = $width
    height = $height
    sampledPixels = $samples
    contentSamples = $contentSamples
    distinctContentColors = $colors.Count
    contentMeanLuminance = $contentMean
    contentContrast = [Math]::Round($maxLum - $minLum, 2)
    contentDarkShare = if ($contentSamples -gt 0) { [Math]::Round($dark / $contentSamples, 4) } else { 1 }
    contentLightShare = if ($contentSamples -gt 0) { [Math]::Round($light / $contentSamples, 4) } else { 1 }
    topChromeDistinctColors = $topColors.Count
    topChromeMeanLuminance = $topMean
    topChromeContrast = [Math]::Round($topMaxLum - $topMinLum, 2)
    topChromeDarkShare = if ($topSamples -gt 0) { [Math]::Round($topDark / $topSamples, 4) } else { 0 }
    topChromeLightShare = if ($topSamples -gt 0) { [Math]::Round($topLight / $topSamples, 4) } else { 0 }
  } | ConvertTo-Json -Compress
} finally {
  if ($bitmap) { $bitmap.Dispose() }
}
`;
  return JSON.parse(await powershell(script, 20000));
}

function assertCapturedPaint(analysis) {
  if (!analysis || analysis.width < 640 || analysis.height < 480) {
    throw new Error(`native screenshot is too small to prove paint: ${JSON.stringify(analysis)}`);
  }
  if (analysis.contentSamples < 1000) {
    throw new Error(`native screenshot sampled too few content pixels: ${JSON.stringify(analysis)}`);
  }
  if (analysis.topChromeDistinctColors < 5 || analysis.topChromeContrast < 24
    || analysis.topChromeDarkShare > 0.995 || analysis.topChromeLightShare > 0.995) {
    throw new Error(`native top chrome does not show a styled composed shell: ${JSON.stringify(analysis)}`);
  }
  if (analysis.distinctContentColors < 6 || analysis.contentContrast < 36) {
    throw new Error(`native content area does not show meaningful painted page contrast: ${JSON.stringify(analysis)}`);
  }
  if (analysis.contentDarkShare > 0.995 || analysis.contentLightShare > 0.995) {
    throw new Error(`native content area is effectively blank: ${JSON.stringify(analysis)}`);
  }
}

function assertStyledTopChrome(analysis, label = "native top chrome") {
  if (!analysis || analysis.width < 640 || analysis.height < 480) {
    throw new Error(`${label} screenshot is too small: ${JSON.stringify(analysis)}`);
  }
  if (analysis.topChromeDistinctColors < 5 || analysis.topChromeContrast < 24
    || analysis.topChromeDarkShare > 0.995 || analysis.topChromeLightShare > 0.995) {
    throw new Error(`${label} is not styled at first paint: ${JSON.stringify(analysis)}`);
  }
}

function assertStyledEarlyContent(analysis, label = "native early content") {
  if (!analysis || analysis.width < 640 || analysis.height < 480) {
    throw new Error(`${label} screenshot is too small: ${JSON.stringify(analysis)}`);
  }
  if (analysis.contentSamples < 1000) {
    throw new Error(`${label} sampled too few content pixels: ${JSON.stringify(analysis)}`);
  }
  if (analysis.distinctContentColors < 4 || analysis.contentContrast < 12) {
    throw new Error(`${label} is not styled enough for first paint: ${JSON.stringify(analysis)}`);
  }
  if (analysis.contentDarkShare > 0.98 || analysis.contentLightShare > 0.995) {
    throw new Error(`${label} is still an unstyled blank surface: ${JSON.stringify(analysis)}`);
  }
}

async function stopTree(pid) {
  try {
    await run("taskkill.exe", ["/PID", String(pid), "/T", "/F"], { stdio: ["ignore", "pipe", "pipe"] });
  } catch {
    // The proof process may already have exited during a failed launch.
  }
}

function includesUrl(row, url) {
  return String(row.CommandLine || "").toLowerCase().includes(url.toLowerCase());
}

function isServo(row) {
  return /servoshell/i.test(String(row.Name || "")) || /servoshell/i.test(String(row.CommandLine || ""));
}

function shellProcessFromTree(tree) {
  return tree.find((row) => isServo(row) && /dist[\\/]index\.html|dist%2Findex\.html|file:\/\/\//i.test(String(row.CommandLine || ""))) || null;
}

function contentProcessFromTree(tree, url) {
  return tree.find((row) => isServo(row) && includesUrl(row, url)) || null;
}

function shellUrlFromProcess(row) {
  const commandLine = String(row?.CommandLine || "");
  const start = commandLine.indexOf("file:///");
  if (start < 0) return null;
  return commandLine.slice(start).trim().replace(/^"|"$/g, "");
}

async function waitForContentProcess(hostPid, url, label) {
  const started = performance.now();
  let latestTree = [];
  while (performance.now() - started < navigationStepTimeoutMs) {
    latestTree = await processTree(hostPid);
    recordProcessTree(latestTree);
    const process = contentProcessFromTree(latestTree, url);
    if (process) return { process, tree: latestTree };
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
  }
  throw new Error(`native content process did not switch to ${label}: ${url}`);
}

async function runNavigationProof(port, sessionId, hostPid) {
  await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.navigate('https://example.com/native-alpha');");
  const alpha = await waitForContentProcess(hostPid, navigationUrls[0], "alpha");
  await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.navigate('https://example.com/native-beta');");
  const beta = await waitForContentProcess(hostPid, navigationUrls[1], "beta");
  const backResult = await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.back();");
  const backed = await waitForContentProcess(hostPid, navigationUrls[0], "back");
  const forwardResult = await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.forward();");
  const forwarded = await waitForContentProcess(hostPid, navigationUrls[1], "forward");
  const reloadResult = await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.reload();");
  await waitForContentProcess(hostPid, navigationUrls[1], "reload");
  const hardReloadResult = await webdriverExecute(port, sessionId, "return window.__TURING_SHELL_API__.navigation.hardReload();");
  await waitForContentProcess(hostPid, navigationUrls[1], "hard-reload");
  return {
    alphaProcessId: alpha.process.ProcessId,
    betaProcessId: beta.process.ProcessId,
    backedProcessId: backed.process.ProcessId,
    forwardedProcessId: forwarded.process.ProcessId,
    backResult,
    forwardResult,
    reloadResult,
    hardReloadResult,
  };
}

async function collectShellFirstPaintMetrics(port, sessionId) {
  const metrics = await webdriverExecute(port, sessionId, `return (() => {
    const root = document.querySelector('.stage.nova');
    const view = document.querySelector('.stage.nova .view');
    const rootStyle = root ? getComputedStyle(root) : null;
    const viewStyle = view ? getComputedStyle(view) : null;
    return {
      href: location.href,
      bootSurfaceRequested: document.documentElement.dataset.turingBootSurfaceRequested,
      bootSurfaceAttachMs: Number(document.documentElement.dataset.turingBootSurfaceAttachMs || NaN),
      shellReadyMs: Number(document.documentElement.dataset.turingShellReadyMs || NaN),
      fullShellReady: document.documentElement.dataset.turingFullShellReady === '1',
      rootExists: Boolean(root),
      viewExists: Boolean(view),
      rootBackground: rootStyle ? rootStyle.backgroundColor : '',
      viewBackground: viewStyle ? viewStyle.backgroundColor : '',
      rootRadius: rootStyle ? rootStyle.borderRadius : '',
      tabCount: Number(root?.dataset?.tabCount || document.documentElement.dataset.turingRuntimeTabCount || 0),
      visibleTabCount: Number(root?.dataset?.visibleTabCount || document.documentElement.dataset.turingRuntimeVisibleTabCount || 0),
    };
  })();`);
  if (!metrics?.rootExists || !metrics?.viewExists) {
    throw new Error(`native shell first paint is missing root/view: ${JSON.stringify(metrics)}`);
  }
  if (metrics.bootSurfaceRequested !== "1") {
    throw new Error(`native shell did not request boot browser surface: ${JSON.stringify(metrics)}`);
  }
  if (!Number.isFinite(metrics.bootSurfaceAttachMs) || metrics.bootSurfaceAttachMs > bootSurfaceAttachBudgetMs) {
    throw new Error(`native boot surface attach exceeded ${bootSurfaceAttachBudgetMs}ms local budget: ${JSON.stringify(metrics)}`);
  }
  if (String(metrics.rootBackground || "").includes("rgba(0, 0, 0, 0)")
    || String(metrics.viewBackground || "").includes("rgba(0, 0, 0, 0)")) {
    throw new Error(`native shell first paint has transparent boot styling: ${JSON.stringify(metrics)}`);
  }
  return metrics;
}

await mkdir(outDir, { recursive: true });
const packageManifest = packagedRelease ? await readJson(resolve(packageDir, "build-manifest.json")) : null;
const hostExe = resolveFromRootOrPackage(argValue("--host-exe") || packageManifest?.binary, packageDir)
  || resolve(root, "target/debug/turing-nova.exe");
const shellDir = resolveFromRootOrPackage(argValue("--shell-dir") || packageManifest?.shell_assets, packageDir);
if (!packagedRelease) {
  await run("node.exe", [resolve(here, "build.mjs"), "--check"]);
  await run("cargo.exe", ["build", "-p", "turing-nova", "--locked"]);
}
const processBaseline = await listBrowserTestProcesses();

const started = performance.now();
const proofId = `native-host-${timestamp()}`;
const stdoutPath = resolve(outDir, `${proofId}.stdout.log`);
const stderrPath = resolve(outDir, `${proofId}.stderr.log`);
const processesPath = resolve(outDir, `${proofId}-processes.json`);
const earlyScreenshotPath = resolve(outDir, `${proofId}-early-window.png`);
const screenshotPath = resolve(outDir, `${proofId}-window.png`);
const webdriverPort = navigationProof ? await findOpenPort() : null;
let sessionId = null;

const hostArgs = [
  "--no-build",
  ...(shellDir ? [`--shell-dir=${shellDir}`] : []),
  ...(webdriverPort ? [`--webdriver-port=${webdriverPort}`] : []),
];
const host = spawn(hostExe, hostArgs, {
  cwd: root,
  env: process.env,
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true,
});

let stdout = "";
let stderr = "";
host.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
host.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
host.on("error", (error) => { stderr += `${error.stack || error.message}\n`; });

let tree = [];
let shellProcess = null;
let contentProcess = null;
let attachObserved = false;
let maxObservedProcessTree = 0;
let maxObservedServoProcesses = 0;
let proofOutput = null;

function recordProcessTree(treeRows) {
  const rows = Array.isArray(treeRows) ? treeRows : [];
  maxObservedProcessTree = Math.max(maxObservedProcessTree, rows.length);
  maxObservedServoProcesses = Math.max(maxObservedServoProcesses, rows.filter((row) => isServo(row)).length);
  if (rows.length > maxNativeProcessTree) {
    throw new Error(`native proof exceeded process tree budget ${maxNativeProcessTree}; observed=${rows.length}`);
  }
}

try {
  while (performance.now() - started < timeoutMs) {
    tree = await processTree(host.pid);
    recordProcessTree(tree);
    shellProcess = shellProcessFromTree(tree) || shellProcess;
    contentProcess = contentProcessFromTree(tree, proofUrl) || contentProcess;
    attachObserved = attachObserved
      || /browser surface attach tab_id=2 decision=(launch|replace|reposition|keep)/i.test(stdout);
    if (shellProcess && contentProcess && attachObserved) break;
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 300));
  }

  tree = await processTree(host.pid);
  recordProcessTree(tree);
  shellProcess = tree.find((row) => isServo(row) && /dist[\\/]index\.html|dist%2Findex\.html|file:\/\/\//i.test(String(row.CommandLine || ""))) || shellProcess;
  contentProcess = tree.find((row) => isServo(row) && includesUrl(row, proofUrl)) || contentProcess;
  attachObserved = attachObserved
    || /browser surface attach tab_id=2 decision=(launch|replace|reposition|keep)/i.test(stdout);

  if (!shellProcess || !contentProcess || !attachObserved) {
    throw new Error(`native host did not prove real content surface: shell=${Boolean(shellProcess)} content=${Boolean(contentProcess)} attach=${attachObserved}`);
  }

  const earlyScreenshot = await captureWindow(
    shellProcess.ProcessId,
    [contentProcess.ProcessId],
    earlyScreenshotPath,
    earlyCaptureSettleMs,
    { showOverlays: false },
  );
  const earlyPaint = await analyzeCapturedPaint(earlyScreenshotPath);
  assertStyledTopChrome(earlyPaint, "native early top chrome");
  assertStyledEarlyContent(earlyPaint, "native early content");

  let navigation = null;
  let firstPaintMetrics = null;
  if (navigationProof) {
    const shellUrl = shellUrlFromProcess(shellProcess);
    if (!shellUrl) throw new Error("could not extract native shell URL for WebDriver proof");
    await waitForWebDriver(webdriverPort);
    const session = await webdriverRequest(webdriverPort, "/session", {
      method: "POST",
      body: JSON.stringify({ capabilities: { alwaysMatch: { browserName: "servo" } } }),
    });
    sessionId = session.sessionId;
    const currentUrl = await webdriverRequest(webdriverPort, `/session/${sessionId}/url`, { method: "GET", timeoutMs: 5000 }).catch(() => "");
    if (!String(currentUrl || "").includes("dist/index.html")) {
      await webdriverRequest(webdriverPort, `/session/${sessionId}/url`, {
        method: "POST",
        body: JSON.stringify({ url: shellUrl }),
        timeoutMs: 30000,
      });
    }
    for (let attempt = 0; attempt < 80; attempt += 1) {
      const ready = await webdriverExecute(webdriverPort, sessionId, `return Boolean(
        window.__TURING_SHELL_API__?.navigation?.navigate
          && window.__TURING_SHELL_API__?.navigation?.hardReload
          && window.__TURING_SHELL_API__?.tabs?.create
      );`).catch(() => false);
      if (ready) break;
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
      if (attempt === 79) {
        const diagnostic = await webdriverExecute(webdriverPort, sessionId, `return {
          href: location.href,
          title: document.title,
          hasRuntime: Boolean(window.__TURING_RUNTIME__),
          hasApi: Boolean(window.__TURING_SHELL_API__),
          hasActions: Boolean(window.__TURING_UI_ACTIONS__),
          body: document.body?.innerText?.slice(0, 160) || ""
        };`).catch((error) => ({ error: error.message }));
        throw new Error(`native shell API did not become ready over WebDriver: ${JSON.stringify(diagnostic)}`);
      }
    }
    firstPaintMetrics = await collectShellFirstPaintMetrics(webdriverPort, sessionId);
    navigation = await runNavigationProof(webdriverPort, sessionId, host.pid);
    tree = await processTree(host.pid);
    recordProcessTree(tree);
    contentProcess = contentProcessFromTree(tree, navigationUrls[1]) || contentProcess;
  }

  await new Promise((resolvePromise) => setTimeout(resolvePromise, captureDelayMs));
  const screenshot = await captureWindow(shellProcess.ProcessId, [contentProcess.ProcessId], screenshotPath);
  const paint = await analyzeCapturedPaint(screenshotPath);
  assertCapturedPaint(paint);
  await writeFile(stdoutPath, stdout);
  await writeFile(stderrPath, stderr);
  await writeFile(processesPath, `${JSON.stringify(tree, null, 2)}\n`);

  proofOutput = {
    kind: "native-host-load-proof",
    platform,
    profile,
    packagedRelease,
    packageDir: packagedRelease ? packageDir : null,
    hostExe,
    shellDir,
    proofUrl,
    elapsedMs: Math.round(performance.now() - started),
    captureDelayMs,
    shellProcessId: shellProcess.ProcessId,
    contentProcessId: contentProcess.ProcessId,
    processBudget: {
      maxNativeProcessTree,
      maxObservedProcessTree,
      maxObservedServoProcesses,
    },
    attachObserved,
    bootSurfaceAttachBudgetMs,
    firstPaintMetrics,
    earlyScreenshotPath,
    earlyPaint,
    screenshotPath,
    paint,
    stdoutPath,
    stderrPath,
    processesPath,
    webdriverPort,
    navigation,
    earlyScreenshot,
    screenshot,
  };
} finally {
  if (sessionId && webdriverPort) {
    await webdriverRequest(webdriverPort, `/session/${sessionId}`, { method: "DELETE", timeoutMs: 1500 }).catch(() => {});
  }
  await writeFile(stdoutPath, stdout).catch(() => {});
  await writeFile(stderrPath, stderr).catch(() => {});
  await writeFile(processesPath, `${JSON.stringify(tree, null, 2)}\n`).catch(() => {});
  await stopTree(host.pid);
  const processCleanup = await assertNoNewBrowserTestProcesses("native host load proof", processBaseline, { ownerPid: host.pid });
  if (proofOutput) {
    proofOutput.processCleanup = processCleanup;
    if (outputJsonPath) {
      await writeFile(outputJsonPath, `${JSON.stringify(proofOutput, null, 2)}\n`);
    }
  }
}

if (proofOutput) {
  console.log(JSON.stringify(proofOutput, null, 2));
}
