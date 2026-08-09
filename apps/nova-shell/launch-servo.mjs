import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = resolve(fileURLToPath(new URL(".", import.meta.url)));
const root = resolve(here, "../..");
const html = resolve(here, "dist/index.html");
const shellOnly = process.argv.includes("--shell-only");

if (!shellOnly) {
  const cargo = process.platform === "win32" ? "cargo.exe" : "cargo";
  const child = spawn(cargo, ["run", "--locked", "-p", "turing-nova"], {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    windowsHide: false,
  });

  child.on("error", (error) => {
    throw error;
  });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exit(code ?? 1);
    }
  });
} else {
const configured = process.env.TURING_SERVO;
const candidates = [
  configured,
  "C:\\ts\\servo\\target\\debug\\servoshell.exe",
  "C:\\ts\\servo\\target\\release\\servoshell.exe",
].filter(Boolean);
const servo = candidates.find((candidate) => existsSync(candidate));

if (!servo) {
  throw new Error(
    "Servo was not found; set TURING_SERVO to an executable servoshell path",
  );
}

if (!existsSync(html)) {
  throw new Error("Nova shell is not built; run npm run build first");
}

const url = new URL(pathToFileURL(html).href);
url.searchParams.set("turing_engine_bridge", "1");
if (process.argv.includes("--live-data")) {
  url.searchParams.set("turing_live_data", "1");
}

const child = spawn(servo, ["--no-native-titlebar", "--window-size", "1440x900", url.href], {
  cwd: here,
  env: { ...process.env, TURING_SERVO_CONTENT_ONLY: "1" },
  stdio: "inherit",
  windowsHide: false,
});

child.on("error", (error) => {
  throw error;
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
}
