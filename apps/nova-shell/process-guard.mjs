import { spawn } from "node:child_process";

const TRACKED_PROCESS_NAMES = new Set(["servoshell.exe", "turing-nova.exe", "nova-browser.exe"]);

function runPowerShell(script, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-Command",
      script,
    ], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`PowerShell process guard timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(`PowerShell process guard failed code=${code}\n${stdout}\n${stderr}`));
    });
  });
}

export async function listBrowserTestProcesses() {
  if (process.platform !== "win32") return [];
  const script = `
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -in @('servoshell.exe','turing-nova.exe','nova-browser.exe') } |
  Select-Object ProcessId, ParentProcessId, Name, CommandLine |
  ConvertTo-Json -Compress -Depth 4
`;
  const text = (await runPowerShell(script)).trim();
  if (!text) return [];
  const parsed = JSON.parse(text);
  return (Array.isArray(parsed) ? parsed : [parsed]).filter((row) => TRACKED_PROCESS_NAMES.has(String(row.Name || "").toLowerCase()));
}

export function summarizeBrowserTestProcesses(processes) {
  const rows = Array.isArray(processes) ? processes : [];
  return {
    total: rows.length,
    servo: rows.filter((row) => String(row.Name || "").toLowerCase() === "servoshell.exe").length,
    native: rows.filter((row) => ["turing-nova.exe", "nova-browser.exe"].includes(String(row.Name || "").toLowerCase())).length,
    processIds: rows.map((row) => Number(row.ProcessId)).filter(Number.isFinite).sort((a, b) => a - b),
  };
}

export function newBrowserTestProcessesSince(baseline, current) {
  const baselineIds = new Set((baseline || []).map((row) => Number(row.ProcessId)).filter(Number.isFinite));
  return (current || []).filter((row) => !baselineIds.has(Number(row.ProcessId)));
}

function ownedProcessLeaks(processes, ownerPid) {
  const pid = Number(ownerPid);
  if (!Number.isFinite(pid)) return processes;
  return (processes || []).filter((row) => (
    Number(row.ProcessId) === pid || Number(row.ParentProcessId) === pid
  ));
}

export async function assertNoNewBrowserTestProcesses(label, baseline, options = {}) {
  const current = await listBrowserTestProcesses();
  const leaked = newBrowserTestProcessesSince(baseline, current);
  const ownedLeaks = options.ownerPid ? ownedProcessLeaks(leaked, options.ownerPid) : leaked;
  if (ownedLeaks.length > 0) {
    throw new Error(`${label} left owned browser test processes running: ${JSON.stringify(summarizeBrowserTestProcesses(ownedLeaks))}`);
  }
  return {
    baseline: summarizeBrowserTestProcesses(baseline),
    current: summarizeBrowserTestProcesses(current),
    leaked: summarizeBrowserTestProcesses(leaked),
    ownedLeaks: summarizeBrowserTestProcesses(ownedLeaks),
  };
}

function runCommand(command, args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: null, stdout, stderr, timedOut: true });
    }, timeoutMs);
    child.stdout?.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}${error.message}`, error });
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut: false });
    });
  });
}

export async function terminateProcessTree(child, label = "browser child", timeoutMs = 2500) {
  if (!child || child.exitCode != null || child.signalCode != null) return { exited: true, forced: false };
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill();
  });
  if (child.exitCode != null || child.signalCode != null) return { exited: true, forced: false };
  if (process.platform === "win32" && Number.isFinite(Number(child.pid))) {
    await runCommand("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], 8000);
    await new Promise((resolve) => {
      if (child.exitCode != null || child.signalCode != null) {
        resolve();
        return;
      }
      const timer = setTimeout(resolve, timeoutMs);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  if (child.exitCode == null && child.signalCode == null) {
    throw new Error(`${label} process did not exit after cleanup pid=${child.pid}`);
  }
  return { exited: true, forced: true };
}
