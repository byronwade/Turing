import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateUpdateManifest } from "./src/desktop-update-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const platform = args.get("platform") || "windows";
const profile = args.get("profile") || "debug";
const channel = args.get("channel") || "dev";
const version = args.get("version") || "0.1.0";
const packageDir = resolve(root, args.get("package-dir") || `dist-desktop/${platform}/${profile}`);
const output = resolve(root, args.get("output") || "dist-desktop/update-manifest.json");
const brandSource = resolve(here, "src/brand/nova-brand.json");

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
      files.push({ rel: rel.replaceAll("\\", "/"), abs });
    }
  }
  return files.sort((a, b) => a.rel.localeCompare(b.rel));
}

async function fileHash(path) {
  return createHash("sha256").update(await readFile(path)).digest("hex").toUpperCase();
}

async function packageDigest(files) {
  const hash = createHash("sha256");
  let size = 0;
  for (const file of files) {
    const data = await readFile(file.abs);
    hash.update(file.rel);
    hash.update("\0");
    hash.update(data);
    hash.update("\0");
    size += data.length;
  }
  return { sha256: hash.digest("hex").toUpperCase(), size };
}

function resolveArtifactPath(value, fallback) {
  const text = String(value || "");
  if (!text) return fallback;
  if (isAbsolute(text)) return text;
  const normalized = text.replaceAll("\\", "/");
  if (normalized.startsWith("dist-desktop/")) return resolve(root, text);
  return resolve(packageDir, text);
}

const manifestPath = join(packageDir, "build-manifest.json");
const brand = await readJson(brandSource);
const buildManifest = await readJson(manifestPath);
const shellDir = resolveArtifactPath(buildManifest.shell_assets, join(packageDir, "shell"));
const binaryPath = resolveArtifactPath(buildManifest.binary, join(packageDir, platform === "windows" ? "turing-nova.exe" : "turing-nova"));
const metadata = await readJson(join(shellDir, "build-metadata.json"));
const files = await listFiles(packageDir);
const digest = await packageDigest(files);
const packageRel = relative(root, packageDir).replaceAll("\\", "/");
const manifest = {
  schema_version: 1,
  app_id: brand.app_id,
  version,
  channel,
  generated_at: new Date().toISOString(),
  source_sha256: String(metadata.source_sha256 || "").toUpperCase(),
  packages: [{
    platform,
    profile,
    path: packageRel,
    manifest_path: relative(root, manifestPath).replaceAll("\\", "/"),
    binary: relative(root, binaryPath).replaceAll("\\", "/"),
    shell_assets: relative(root, shellDir).replaceAll("\\", "/"),
    package_sha256: digest.sha256,
    size_bytes: digest.size,
    source_sha256: String(metadata.source_sha256 || "").toUpperCase(),
    build_metadata_sha256: await fileHash(join(shellDir, "build-metadata.json")),
    test_results_sha256: await fileHash(join(shellDir, "test-results.json")),
  }],
};
const validation = validateUpdateManifest(manifest);
await writeFile(output, `${JSON.stringify({ ...manifest, validation }, null, 2)}\n`);
console.log(JSON.stringify({ output, ...validation }, null, 2));
if (!validation.valid) process.exit(1);
