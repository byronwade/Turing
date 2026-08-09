import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdir, readFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { ensureNovaBrandAssets } from "./generate-brand-assets.mjs";

const execFileAsync = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const started = performance.now();

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function extractAssociatedIcon(exePath, outputPath) {
  await mkdir(dirname(outputPath), { recursive: true });
  const script = `
$exe = '${exePath.replaceAll("'", "''")}'
$out = '${outputPath.replaceAll("'", "''")}'
Add-Type -AssemblyName System.Drawing
$icon = [System.Drawing.Icon]::ExtractAssociatedIcon($exe)
if ($null -eq $icon) { throw "No associated icon found" }
$bitmap = $icon.ToBitmap()
$bitmap.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$bitmap.Dispose()
$icon.Dispose()
`;
  await execFileAsync("powershell.exe", [
    "-NoProfile",
    "-ExecutionPolicy",
    "Bypass",
    "-Command",
    script,
  ]);
  const info = await stat(outputPath);
  assert.ok(info.size > 100, "extracted native executable icon should be non-empty");
  return info.size;
}

const brand = await ensureNovaBrandAssets();
const cargoToml = await readFile(resolve(root, "apps/turing-nova/Cargo.toml"), "utf8");
const buildRs = await readFile(resolve(root, "apps/turing-nova/build.rs"), "utf8");
const mainRs = await readFile(resolve(root, "apps/turing-nova/src/main.rs"), "utf8");
const desktopBuild = await readFile(resolve(root, "tools/build-desktop.ps1"), "utf8");

assert.equal(brand.product_name, "Nova Browser");
assert.equal(brand.app_id, "nova-browser");
assert.equal(brand.executable_name, "nova-browser");
assert.match(cargoToml, /description = "Native desktop host for Nova Browser"/);
assert.match(cargoToml, /build = "build\.rs"/);
assert.ok(buildRs.includes("nova-logo.ico"), "native build script should embed the generated ICO");
assert.ok(buildRs.includes("nova-browser.rc"), "native build script should create a Windows resource file");
assert.ok(buildRs.includes("VERSIONINFO"), "native build script should embed Windows version metadata");
assert.ok(buildRs.includes('VALUE "FileDescription", "Nova Browser\\0"'), "native Windows metadata should use Nova Browser");
assert.ok(buildRs.includes('VALUE "ProductName", "Nova Browser\\0"'), "native Windows product metadata should use Nova Browser");
assert.ok(buildRs.includes('VALUE "OriginalFilename", "nova-browser.exe\\0"'), "native Windows original filename should use Nova Browser executable name");
assert.ok(buildRs.includes("rc.exe"), "native build script should use the Windows resource compiler");
assert.ok(buildRs.includes("cargo:rustc-link-arg-bin=turing-nova"), "native icon resource should link into the turing-nova binary");
assert.ok(mainRs.includes("nova_windows_icon_path"), "native host should resolve the shared Nova icon");
assert.ok(mainRs.includes("Set-NovaWindowIcon"), "attached browser windows should receive the Nova icon");
assert.ok(mainRs.includes("WM_SETICON"), "native windows should set small and large window icons");
assert.ok(mainRs.includes("LoadImage"), "native window icon hook should load the generated ICO file");

const buildShellIndex = desktopBuild.indexOf('npm" -CommandArgs @("run", "build")');
const cargoBuildIndex = desktopBuild.indexOf('cargo" -CommandArgs $cargoArgs');
assert.ok(buildShellIndex >= 0, "desktop build should build shell assets");
assert.ok(cargoBuildIndex > buildShellIndex, "desktop build should generate brand assets before cargo embeds the icon");
assert.ok(desktopBuild.includes("nova-brand.json"), "desktop build should read the shared Nova brand source");
assert.ok(desktopBuild.includes("$NovaExecutableName"), "desktop build should package the brand executable name");

let extractedIcon = null;
const releaseExe = resolve(root, "dist-desktop/windows/release/nova-browser.exe");
if (process.platform === "win32" && await exists(releaseExe)) {
  const outputPath = resolve(root, "tmp-screenshots/native-branding-exe-icon.png");
  const bytes = await extractAssociatedIcon(releaseExe, outputPath);
  extractedIcon = { path: outputPath, bytes };
}

console.log(JSON.stringify({
  kind: "native-branding",
  product: brand.product_name,
  appId: brand.app_id,
  embeddedIcon: "apps/nova-shell/src/brand/generated/nova-logo.ico",
  extractedIcon,
  duration_ms: Number((performance.now() - started).toFixed(3)),
}, null, 2));
