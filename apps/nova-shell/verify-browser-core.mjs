import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { listBrowserTestProcesses, summarizeBrowserTestProcesses } from "./process-guard.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const heavy = process.argv.includes("--heavy");

const steps = [
  { name: "build check", command: process.execPath, args: ["build.mjs", "--check"], opensWindows: false },
  { name: "model tests", command: process.execPath, args: ["test-models.mjs"], opensWindows: false },
  { name: "browser session model", command: process.execPath, args: ["test-browser-session-model.mjs"], opensWindows: false },
  { name: "shell navigation flow", command: process.execPath, args: ["test-shell-navigation-flow.mjs"], opensWindows: true },
  { name: "window screenshots", command: process.execPath, args: ["capture-window-screenshots.mjs"], opensWindows: true },
  { name: "240 shell real tabs", command: process.execPath, args: ["stress-shell-real-tabs.mjs", "--count=240", "--max-open-ms=50"], opensWindows: true },
  { name: "incremental build benchmark", command: process.execPath, args: ["bench-incremental-build.mjs"], opensWindows: false },
  { name: "startup benchmark", command: process.execPath, args: ["bench-startup.mjs"], opensWindows: true },
  ...(heavy ? [
    { name: "240 real browser contexts", command: process.execPath, args: ["stress-real-tabs.mjs", "--count=240", "--mode=open", "--profile=fast", "--timeout-ms=15000", "--max-total-ms=240000", "--progress-every=20"], opensWindows: true },
    { name: "native navigation proof", command: process.execPath, args: ["prove-native-host-load.mjs", "--navigation"], opensWindows: true },
  ] : []),
];

function runStep(step) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const child = spawn(step.command, step.args, {
      cwd: here,
      env: process.env,
      stdio: "inherit",
      windowsHide: true,
    });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      const elapsedMs = Math.round(performance.now() - started);
      if (code === 0) {
        resolve({ name: step.name, elapsedMs });
        return;
      }
      reject(new Error(`${step.name} failed code=${code} signal=${signal || "none"} after ${elapsedMs}ms`));
    });
  });
}

async function assertCleanBefore(step) {
  if (!step.opensWindows) return;
  const processes = await listBrowserTestProcesses();
  if (processes.length > 0) {
    throw new Error(`refusing to start ${step.name}; browser test processes already running: ${JSON.stringify(summarizeBrowserTestProcesses(processes))}`);
  }
}

const results = [];
for (const step of steps) {
  await assertCleanBefore(step);
  console.error(`[verify-browser-core] start ${step.name}`);
  results.push(await runStep(step));
}

const remaining = await listBrowserTestProcesses();
if (remaining.length > 0) {
  throw new Error(`browser core verification left processes running: ${JSON.stringify(summarizeBrowserTestProcesses(remaining))}`);
}

console.log(JSON.stringify({
  kind: "browser-core-verification",
  heavy,
  steps: results,
}, null, 2));
