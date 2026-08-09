import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { ensureNovaBrandAssets } from "./generate-brand-assets.mjs";

const here = dirname(fileURLToPath(import.meta.url));

async function existsWithBytes(path, minBytes = 1) {
  const info = await stat(path);
  assert.ok(info.size >= minBytes, `${path} should be at least ${minBytes} bytes`);
  return info.size;
}

const started = performance.now();
const brand = await ensureNovaBrandAssets();
const html = await readFile(resolve(here, "src/index.html"), "utf8");
const msixWriter = await readFile(resolve(here, "write-windows-msix.mjs"), "utf8");
const macosWriter = await readFile(resolve(here, "write-macos-app-bundle.mjs"), "utf8");
const build = await readFile(resolve(here, "build.mjs"), "utf8");
const packageJson = JSON.parse(await readFile(resolve(here, "package.json"), "utf8"));
const manifest = JSON.parse(await readFile(join(brand.outputDir, "brand-assets.json"), "utf8"));

assert.equal(brand.product_name, "Nova Browser");
assert.equal(brand.short_name, "Nova");
assert.equal(brand.app_id, "nova-browser");
assert.equal(brand.executable_name, "nova-browser");
assert.equal(packageJson.name, "@nova/browser-shell");
assert.match(html, /<title>Nova Browser<\/title>/);
assert.match(html, /<link rel="icon" href="\.\/brand\/nova-logo\.svg" type="image\/svg\+xml" \/>/);
assert.equal(manifest.product_name, brand.product_name);
assert.equal(manifest.source_sha256, brand.source_sha256);
assert.equal(manifest.executable_name, brand.executable_name);
assert.equal(manifest.assets.png.length, 11);

await existsWithBytes(join(brand.outputDir, "nova-logo.svg"), 1000);
await existsWithBytes(join(brand.outputDir, "nova-logo-16.png"), 100);
await existsWithBytes(join(brand.outputDir, "nova-logo-44.png"), 200);
await existsWithBytes(join(brand.outputDir, "nova-logo-150.png"), 1000);
await existsWithBytes(join(brand.outputDir, "nova-logo-256.png"), 2000);
await existsWithBytes(join(brand.outputDir, "nova-logo.ico"), 1000);
await existsWithBytes(join(brand.outputDir, "NovaBrowser.icns"), 1000);
await existsWithBytes(resolve(here, "src/brand/nova-logo-concept.png"), 1000);
assert.ok(manifest.concept_source, "brand manifest should fingerprint the generated concept source");
assert.match(manifest.concept_source.path.replaceAll("\\", "/"), /src\/brand\/nova-logo-concept\.png$/);
assert.ok(manifest.concept_source.size >= 1000, "brand concept source should be non-empty");

assert.ok(build.includes("ensureNovaBrandAssets"), "build should generate brand assets");
assert.ok(build.includes("dist, \"brand\""), "build should copy brand assets into dist/brand");
assert.ok(build.includes("brand_source_sha256"), "build metadata should fingerprint brand source");
assert.ok(msixWriter.includes("ensureNovaBrandAssets"), "MSIX writer should use generated brand assets");
assert.ok(msixWriter.includes("brand.product_name"), "MSIX manifest should use the brand product name");
assert.ok(msixWriter.includes("brand.executable_name"), "MSIX manifest should use the brand executable name");
assert.ok(msixWriter.includes("brand.windows_identity"), "MSIX manifest should use the brand Windows identity");
assert.ok(!msixWriter.includes("solidPng"), "MSIX writer should not generate placeholder icons");
assert.ok(!msixWriter.includes("Turing Nova"), "MSIX package metadata should not use old product branding");
assert.ok(macosWriter.includes("ensureNovaBrandAssets"), "macOS app writer should use generated brand assets");
assert.ok(macosWriter.includes("Nova Browser.app"), "macOS app bundle should use the product name");
assert.ok(macosWriter.includes("NovaBrowser.icns"), "macOS app bundle should use the generated ICNS");
assert.ok(macosWriter.includes("brand.executable_name"), "macOS app bundle should use the brand executable name");
assert.ok(macosWriter.includes("brand.bundle_identifier"), "macOS app bundle should use the brand bundle id");
assert.ok(macosWriter.includes("brand.product_name"), "macOS app bundle should use the brand product name");

console.log(JSON.stringify({
  kind: "brand-assets",
  product: brand.product_name,
  appId: brand.app_id,
  pngCount: manifest.assets.png.length,
  outputDir: brand.outputDir,
  duration_ms: Number((performance.now() - started).toFixed(3)),
}, null, 2));
