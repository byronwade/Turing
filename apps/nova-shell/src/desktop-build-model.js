export const DESKTOP_PLATFORMS = Object.freeze(["windows", "macos"]);
export const DESKTOP_PROFILES = Object.freeze(["debug", "release"]);
export const DESKTOP_WORKFLOW = "desktop-host-build.yml";

function normalizePlatform(platform = "windows") {
  const value = String(platform || "windows").toLowerCase();
  return value === "all" || DESKTOP_PLATFORMS.includes(value) ? value : "windows";
}

function normalizeRef(ref = "main") {
  const value = String(ref || "main").trim();
  return /^[A-Za-z0-9._/-]{1,120}$/.test(value) ? value : "main";
}

function psBoolSwitch(enabled, name) {
  return enabled ? [`-${name}`] : [];
}

function buildDesktopCommand({ platform, release = false, remoteMac = false, ref = "main" }) {
  return [
    "powershell",
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    "tools/build-desktop.ps1",
    "-Platform",
    platform,
    ...psBoolSwitch(release, "Release"),
    ...psBoolSwitch(remoteMac, "RemoteMac"),
    "-Ref",
    normalizeRef(ref),
  ];
}

function targetForWindows({ release }) {
  const profile = release ? "release" : "debug";
  return {
    platform: "windows",
    profile,
    strategy: "local",
    runnableFromWindows: true,
    command: buildDesktopCommand({ platform: "windows", release }),
    artifactName: "nova-browser-windows",
    binaryRel: `dist-desktop/cargo-target/windows/${profile}/turing-nova.exe`,
    packagedBinaryRel: `dist-desktop/windows/${profile}/nova-browser.exe`,
    packagedRel: `dist-desktop/windows/${profile}`,
    shellAssetsRel: "apps/nova-shell/dist",
    workflowChecks: [
      "npm run test:contracts --prefix apps/nova-shell",
      "cargo test --locked -p turing-nova",
    ],
    steps: [
      "npm run build --prefix apps/nova-shell",
      `cargo build --locked -p turing-nova${release ? " --release" : ""}`,
      `package target/${profile}/turing-nova.exe as nova-browser.exe with apps/nova-shell/dist`,
    ],
  };
}

function targetForMacos({ release, remoteMac, ref }) {
  const profile = release ? "release" : "debug";
  return {
    platform: "macos",
    profile,
    strategy: "github-actions-macos-runner",
    runnableFromWindows: Boolean(remoteMac),
    command: buildDesktopCommand({ platform: "macos", release, remoteMac: true, ref }),
    workflow: DESKTOP_WORKFLOW,
    workflowInput: { platform: "macos", ref: normalizeRef(ref) },
    artifactName: "nova-browser-macos",
    binaryRel: `target/${profile}/turing-nova`,
    packagedBinaryRel: `dist-desktop/macos/${profile}/nova-browser`,
    packagedRel: `dist-desktop/macos/${profile}`,
    shellAssetsRel: "apps/nova-shell/dist",
    workflowChecks: [
      "npm run test:contracts --prefix apps/nova-shell",
      "cargo test --locked -p turing-nova",
      "gh workflow view desktop-host-build.yml --ref <ref> --yaml before remote macOS dispatch",
      "npm run sign:macos-app:preflight --prefix apps/nova-shell reports missing release credentials without exposing secrets",
      "npm run write:desktop-production-readiness --prefix apps/nova-shell -- --platform=macos --profile=release writes a macOS readiness snapshot",
      "npm run screenshot:window --prefix apps/nova-shell after the workflow detects executable TURING_SERVO",
    ],
    reason: remoteMac
      ? "macOS artifacts build on the macOS GitHub Actions runner from this Windows desktop command."
      : "macOS native artifacts require the remote macOS runner; rerun with -RemoteMac.",
    steps: [
      `verify ${DESKTOP_WORKFLOW} is published on ${normalizeRef(ref)}`,
      `gh workflow run ${DESKTOP_WORKFLOW} --ref ${normalizeRef(ref)} -f platform=macos`,
      "download nova-browser-macos artifact from the completed workflow",
      "confirm dist-desktop/macos-release-signing.json exists when release credentials are configured",
      "confirm dist-desktop/macos-release-production-readiness.json exists for the release gate",
    ],
  };
}

export function buildDesktopPlan(options = {}) {
  const platform = normalizePlatform(options.platform);
  const release = Boolean(options.release);
  const remoteMac = Boolean(options.remoteMac);
  const ref = normalizeRef(options.ref);
  const requestedPlatforms = platform === "all" ? DESKTOP_PLATFORMS : [platform];
  const targets = requestedPlatforms.map((item) => (
    item === "windows"
      ? targetForWindows({ release })
      : targetForMacos({ release, remoteMac, ref })
  ));
  return {
    schemaVersion: 1,
    profile: release ? "release" : "debug",
    requestedPlatforms,
    targets,
    windowsDesktopReady: targets.every((target) => target.runnableFromWindows),
    commands: targets.map((target) => target.command.join(" ")),
  };
}

export function summarizeDesktopPlan(plan) {
  const targets = Array.isArray(plan?.targets) ? plan.targets : [];
  return {
    total: targets.length,
    runnable: targets.filter((target) => target.runnableFromWindows).length,
    local: targets.filter((target) => target.strategy === "local").length,
    remote: targets.filter((target) => target.strategy === "github-actions-macos-runner").length,
    artifacts: targets.map((target) => target.artifactName),
  };
}
