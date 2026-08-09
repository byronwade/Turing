import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDesktopPackageSnapshot } from "./src/desktop-release-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const platform = args.get("platform") || "windows";
const profile = args.get("profile") || "debug";
const packageDir = resolve(root, args.get("package-dir") || `dist-desktop/${platform}/${profile}`);
const manifestPath = join(packageDir, "build-manifest.json");

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}

async function listFiles(dir, prefix = "") {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(abs, rel));
    } else if (entry.isFile()) {
      const info = await stat(abs);
      files.push({ rel, abs, size: info.size });
    }
  }
  return files;
}

const manifest = await readJson(manifestPath);
const shellDir = resolve(manifest.shell_assets || join(packageDir, "shell"));
const shellFiles = await listFiles(shellDir);
const packageFiles = await listFiles(packageDir);
const buildMetadata = await readJson(join(shellDir, "build-metadata.json"));
const testResults = await readJson(join(shellDir, "test-results.json"));
const expectedSourceSha256 = args.get("source") || buildMetadata.design_tokens?.source_sha256 || "";
const shellFileSizes = Object.fromEntries(shellFiles.map((file) => [file.rel, file.size]));
const packageFileKeys = packageFiles.flatMap((file) => [
  file.abs,
  file.rel,
  relative(root, file.abs).replaceAll("\\", "/"),
]);
const packageFileSizes = Object.fromEntries(packageFiles.flatMap((file) => [
  [file.abs, file.size],
  [file.rel, file.size],
  [relative(root, file.abs).replaceAll("\\", "/"), file.size],
]));
const report = validateDesktopPackageSnapshot({
  manifest,
  packageFiles: packageFileKeys,
  packageFileSizes,
  shellFiles: shellFiles.map((file) => file.rel),
  shellFileSizes,
  buildMetadata,
  testResults,
}, { expectedSourceSha256 });

console.log(JSON.stringify(report, null, 2));
if (!report.installReady) process.exit(1);
