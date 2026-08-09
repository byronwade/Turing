import { createHash } from "node:crypto";
import { copyFile, cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNovaBrandAssets } from "./generate-brand-assets.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const source = resolve(root, "docs/ui-runtime/design-lab/turing-nova-design-source.jsx");
const tokenSource = resolve(root, "design/tokens.json");
const brandSource = resolve(here, "src/brand/nova-brand.json");
const brandAssetsManifest = resolve(here, "src/brand/generated/brand-assets.json");
const dist = resolve(here, "dist");
const output = resolve(dist, "nova-shell.js");
const fullOutput = resolve(dist, "nova-full.js");
const metadataFile = resolve(dist, "build-metadata.json");
const htmlOutput = resolve(dist, "index.html");
const shellDataOutput = resolve(dist, "shell-data.json");
const testResultsOutput = resolve(dist, "test-results.json");
const brandLogoOutput = resolve(dist, "brand/nova-logo.svg");
const agentAutomationModel = resolve(here, "src/agent-automation-model.js");
const agentModeModel = resolve(here, "src/agent-mode-model.js");
const agentSecurityModel = resolve(here, "src/agent-security-model.js");
const adblockModel = resolve(here, "src/adblock-model.js");
const captureModel = resolve(here, "src/capture-model.js");
const commandPaletteComponent = resolve(here, "src/command-palette.jsx");
const commandPaletteModel = resolve(here, "src/command-palette-model.js");
const developerTestModel = resolve(here, "src/developer-test-model.js");
const devtoolsModel = resolve(here, "src/devtools-model.js");
const downloadModel = resolve(here, "src/download-model.js");
const desktopBuildModel = resolve(here, "src/desktop-build-model.js");
const desktopProductionModel = resolve(here, "src/desktop-production-model.js");
const desktopReleaseModel = resolve(here, "src/desktop-release-model.js");
const desktopUpdateModel = resolve(here, "src/desktop-update-model.js");
const productionReleaseGateModel = resolve(here, "src/production-release-gate-model.js");
const entry = resolve(here, "src/entry.jsx");
const bootShell = resolve(here, "src/boot-shell.jsx");
const browserSessionModel = resolve(here, "src/browser-session-model.js");
const engineBridge = resolve(here, "src/engine-bridge.js");
const fullShell = resolve(here, "src/full-shell.jsx");
const findModel = resolve(here, "src/find-model.js");
const extensionsModel = resolve(here, "src/extensions-model.js");
const focusModel = resolve(here, "src/focus-model.js");
const historyModel = resolve(here, "src/history-model.js");
const libraryModel = resolve(here, "src/library-model.js");
const linkHintsModel = resolve(here, "src/link-hints-model.js");
const liveData = resolve(here, "src/live-data.js");
const loadPerformance = resolve(here, "src/load-performance.js");
const lucideShim = resolve(here, "src/lucide-shim.js");
const novaShellCss = resolve(here, "src/nova-shell-css.js");
const navigationChrome = resolve(here, "src/navigation-chrome.jsx");
const navigationController = resolve(here, "src/navigation-controller.js");
const panesModel = resolve(here, "src/panes-model.js");
const platformChrome = resolve(here, "src/platform-chrome.js");
const profileSessionModel = resolve(here, "src/profile-session-model.js");
const resourcesModel = resolve(here, "src/resources-model.js");
const runtimeMetrics = resolve(here, "src/runtime-metrics.js");
const shellApi = resolve(here, "src/shell-api.js");
const shellViewModel = resolve(here, "src/shell-view-model.js");
const settingsModel = resolve(here, "src/settings-model.js");
const sidebarModel = resolve(here, "src/sidebar-model.js");
const siteControlsModel = resolve(here, "src/site-controls-model.js");
const tabController = resolve(here, "src/tab-controller.js");
const tabsChrome = resolve(here, "src/tabs-chrome.jsx");
const tabModel = resolve(here, "src/tab-model.js");
const testRunRequest = resolve(here, "src/test-run-request.json");
const testRunnerModel = resolve(here, "src/test-runner-model.js");
const vaultModel = resolve(here, "src/vault-model.js");
const virtualListModel = resolve(here, "src/virtual-list-model.js");
const windowControls = resolve(here, "src/window-controls.jsx");
const html = resolve(here, "src/index.html");
const shellData = resolve(here, "src/shell-data.json");
const testResults = resolve(here, "src/test-results.json");
const packageJson = resolve(here, "package.json");
const packageLock = resolve(here, "package-lock.json");

const check = process.argv.includes("--check");
const clean = process.argv.includes("--clean");
const force = process.argv.includes("--force");
const GENERATED_BY = "apps/nova-shell/build.mjs";
const CACHE_SCHEMA = 29;

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex").toUpperCase();

async function readOptional(path) {
  try {
    return await readFile(path);
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function statOptional(path) {
  try {
    const info = await stat(path, { bigint: true });
    return {
      size: Number(info.size),
      mtime_ns: info.mtimeNs.toString(),
    };
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function readMetadata() {
  try {
    return JSON.parse(await readFile(metadataFile, "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return null;
    throw error;
  }
}

async function inputStats() {
  return {
    agent_automation_model: await statOptional(agentAutomationModel),
    agent_mode_model: await statOptional(agentModeModel),
    agent_security_model: await statOptional(agentSecurityModel),
    adblock_model: await statOptional(adblockModel),
    capture_model: await statOptional(captureModel),
    command_palette_component: await statOptional(commandPaletteComponent),
    command_palette_model: await statOptional(commandPaletteModel),
    developer_test_model: await statOptional(developerTestModel),
    devtools_model: await statOptional(devtoolsModel),
    download_model: await statOptional(downloadModel),
    desktop_build_model: await statOptional(desktopBuildModel),
    desktop_production_model: await statOptional(desktopProductionModel),
    desktop_release_model: await statOptional(desktopReleaseModel),
    desktop_update_model: await statOptional(desktopUpdateModel),
    production_release_gate_model: await statOptional(productionReleaseGateModel),
    source: await statOptional(source),
    tokens: await statOptional(tokenSource),
    brand_source: await statOptional(brandSource),
    brand_assets_manifest: await statOptional(brandAssetsManifest),
    entry: await statOptional(entry),
    boot_shell: await statOptional(bootShell),
    browser_session_model: await statOptional(browserSessionModel),
    engine_bridge: await statOptional(engineBridge),
    full_shell: await statOptional(fullShell),
    find_model: await statOptional(findModel),
    extensions_model: await statOptional(extensionsModel),
    focus_model: await statOptional(focusModel),
    history_model: await statOptional(historyModel),
    library_model: await statOptional(libraryModel),
    link_hints_model: await statOptional(linkHintsModel),
    live_data: await statOptional(liveData),
    load_performance: await statOptional(loadPerformance),
    lucide_shim: await statOptional(lucideShim),
    navigation_chrome: await statOptional(navigationChrome),
    navigation_controller: await statOptional(navigationController),
    panes_model: await statOptional(panesModel),
    platform_chrome: await statOptional(platformChrome),
    profile_session_model: await statOptional(profileSessionModel),
    resources_model: await statOptional(resourcesModel),
    runtime_metrics: await statOptional(runtimeMetrics),
    shell_api: await statOptional(shellApi),
    shell_view_model: await statOptional(shellViewModel),
    settings_model: await statOptional(settingsModel),
    sidebar_model: await statOptional(sidebarModel),
    site_controls_model: await statOptional(siteControlsModel),
    tab_controller: await statOptional(tabController),
    tabs_chrome: await statOptional(tabsChrome),
    tab_model: await statOptional(tabModel),
    test_run_request: await statOptional(testRunRequest),
    test_runner_model: await statOptional(testRunnerModel),
    vault_model: await statOptional(vaultModel),
    virtual_list_model: await statOptional(virtualListModel),
    window_controls: await statOptional(windowControls),
    html: await statOptional(html),
    shell_data: await statOptional(shellData),
    test_results: await statOptional(testResults),
    package_json: await statOptional(packageJson),
    package_lock: await statOptional(packageLock),
  };
}

function sameJson(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function validateCachedMetadata(metadata) {
  const inputs = metadata.bundle_inputs || [];
  if (!inputs.some((input) => input.includes("preact"))) {
    throw new Error("cached Nova bundle metadata does not contain the expected Preact runtime");
  }
  if (!inputs.some((input) => input.includes("turing-nova-design-source.jsx"))) {
    throw new Error("cached Nova bundle metadata does not contain the canonical source artifact");
  }
  if (metadata.design_tokens?.source_sha256 !== metadata.source_sha256) {
    throw new Error("cached Nova bundle metadata has stale design-token provenance");
  }
  if (!metadata.bundle_outputs?.some((outputPath) => outputPath.endsWith("nova-full.js"))) {
    throw new Error("cached Nova bundle metadata does not contain the full shell chunk");
  }
}

if (clean) {
  await rm(dist, { recursive: true, force: true });
  process.stdout.write("Nova shell build output removed\n");
  process.exit(0);
}

const brandAssets = await ensureNovaBrandAssets();
const stats = await inputStats();

if (!force) {
  const metadata = await readMetadata();
  const outputStats = await statOptional(output);
  const fullOutputStats = await statOptional(fullOutput);
  const htmlOutputStats = await statOptional(htmlOutput);
  const shellDataOutputStats = await statOptional(shellDataOutput);
  const testResultsOutputStats = await statOptional(testResultsOutput);
  const brandLogoOutputStats = await statOptional(brandLogoOutput);
  const hit = metadata
    && metadata.generated_by === GENERATED_BY
    && metadata.build_cache?.schema_version === CACHE_SCHEMA
    && sameJson(metadata.input_stats, stats)
    && outputStats?.size === metadata.entry_output_bytes
    && fullOutputStats?.size === metadata.full_output_bytes
    && htmlOutputStats?.size === stats.html?.size
    && shellDataOutputStats?.size === stats.shell_data?.size
    && testResultsOutputStats?.size === stats.test_results?.size
    && brandLogoOutputStats?.size === brandAssets.assets.svg.size;
  if (hit) {
    if (check) validateCachedMetadata(metadata);
    process.stdout.write(
      `Nova shell build cache hit: ${metadata.output_bytes} bytes total, entry ${metadata.entry_output_bytes} bytes, full ${metadata.full_output_bytes} bytes, source ${metadata.source_sha256}\n`,
    );
    process.exit(0);
  }
}

const [agentAutomationModelBytes, agentModeModelBytes, agentSecurityModelBytes, adblockModelBytes, captureModelBytes, commandPaletteModelBytes, developerTestModelBytes, devtoolsModelBytes, downloadModelBytes, desktopBuildModelBytes, desktopProductionModelBytes, desktopReleaseModelBytes, desktopUpdateModelBytes, productionReleaseGateModelBytes, sourceBytes, tokenBytes, brandSourceBytes, brandAssetsManifestBytes, entryBytes, bootShellBytes, browserSessionModelBytes, engineBridgeBytes, fullShellBytes, findModelBytes, extensionsModelBytes, focusModelBytes, historyModelBytes, libraryModelBytes, linkHintsModelBytes, liveDataBytes, loadPerformanceBytes, lucideShimBytes, novaShellCssBytes, navigationControllerBytes, panesModelBytes, platformChromeBytes, profileSessionModelBytes, resourcesModelBytes, runtimeMetricsBytes, shellApiBytes, shellViewModelBytes, settingsModelBytes, sidebarModelBytes, siteControlsModelBytes, tabControllerBytes, tabModelBytes, testRunRequestBytes, testRunnerModelBytes, vaultModelBytes, virtualListModelBytes, windowControlsBytes, htmlBytes, shellDataBytes, testResultsBytes, packageJsonBytes, packageLockBytes] = await Promise.all([
  readFile(agentAutomationModel),
  readFile(agentModeModel),
  readFile(agentSecurityModel),
  readFile(adblockModel),
  readFile(captureModel),
  readFile(commandPaletteModel),
  readFile(developerTestModel),
  readFile(devtoolsModel),
  readFile(downloadModel),
  readFile(desktopBuildModel),
  readFile(desktopProductionModel),
  readFile(desktopReleaseModel),
  readFile(desktopUpdateModel),
  readFile(productionReleaseGateModel),
  readFile(source),
  readFile(tokenSource),
  readFile(brandSource),
  readFile(brandAssetsManifest),
  readFile(entry),
  readFile(bootShell),
  readFile(browserSessionModel),
  readFile(engineBridge),
  readFile(fullShell),
  readFile(findModel),
  readFile(extensionsModel),
  readFile(focusModel),
  readFile(historyModel),
  readFile(libraryModel),
  readFile(linkHintsModel),
  readFile(liveData),
  readFile(loadPerformance),
  readFile(lucideShim),
  readFile(novaShellCss),
  readFile(navigationController),
  readFile(panesModel),
  readFile(platformChrome),
  readFile(profileSessionModel),
  readFile(resourcesModel),
  readFile(runtimeMetrics),
  readFile(shellApi),
  readFile(shellViewModel),
  readFile(settingsModel),
  readFile(sidebarModel),
  readFile(siteControlsModel),
  readFile(tabController),
  readFile(tabModel),
  readFile(testRunRequest),
  readFile(testRunnerModel),
  readFile(vaultModel),
  readFile(virtualListModel),
  readFile(windowControls),
  readFile(html),
  readFile(shellData),
  readFile(testResults),
  readFile(packageJson),
  readOptional(packageLock),
]);
const sourceText = sourceBytes.toString("utf8");
const sourceHash = sha256(sourceBytes);
const tokens = JSON.parse(tokenBytes.toString("utf8"));
if (tokens.source !== "docs/ui-runtime/design-lab/turing-nova-design-source.jsx"
  || tokens.source_sha256 !== sourceHash) {
  throw new Error("design/tokens.json is stale or points at a different Nova source");
}

const inputFingerprints = {
  agent_automation_model_sha256: sha256(agentAutomationModelBytes),
  agent_mode_model_sha256: sha256(agentModeModelBytes),
  agent_security_model_sha256: sha256(agentSecurityModelBytes),
  adblock_model_sha256: sha256(adblockModelBytes),
  capture_model_sha256: sha256(captureModelBytes),
  command_palette_model_sha256: sha256(commandPaletteModelBytes),
  developer_test_model_sha256: sha256(developerTestModelBytes),
  devtools_model_sha256: sha256(devtoolsModelBytes),
  download_model_sha256: sha256(downloadModelBytes),
  desktop_build_model_sha256: sha256(desktopBuildModelBytes),
  desktop_production_model_sha256: sha256(desktopProductionModelBytes),
  desktop_release_model_sha256: sha256(desktopReleaseModelBytes),
  desktop_update_model_sha256: sha256(desktopUpdateModelBytes),
  production_release_gate_model_sha256: sha256(productionReleaseGateModelBytes),
  source_sha256: sourceHash,
  tokens_sha256: sha256(tokenBytes),
  brand_source_sha256: sha256(brandSourceBytes),
  brand_assets_manifest_sha256: sha256(brandAssetsManifestBytes),
  entry_sha256: sha256(entryBytes),
  boot_shell_sha256: sha256(bootShellBytes),
  browser_session_model_sha256: sha256(browserSessionModelBytes),
  engine_bridge_sha256: sha256(engineBridgeBytes),
  full_shell_sha256: sha256(fullShellBytes),
  find_model_sha256: sha256(findModelBytes),
  extensions_model_sha256: sha256(extensionsModelBytes),
  focus_model_sha256: sha256(focusModelBytes),
  history_model_sha256: sha256(historyModelBytes),
  library_model_sha256: sha256(libraryModelBytes),
  link_hints_model_sha256: sha256(linkHintsModelBytes),
  live_data_sha256: sha256(liveDataBytes),
  load_performance_sha256: sha256(loadPerformanceBytes),
  lucide_shim_sha256: sha256(lucideShimBytes),
  // The stylesheet moved out of the design source; fingerprint it here so the
  // bundle provenance still covers every input that shapes the shell.
  nova_shell_css_sha256: sha256(novaShellCssBytes),
  navigation_controller_sha256: sha256(navigationControllerBytes),
  panes_model_sha256: sha256(panesModelBytes),
  platform_chrome_sha256: sha256(platformChromeBytes),
  profile_session_model_sha256: sha256(profileSessionModelBytes),
  resources_model_sha256: sha256(resourcesModelBytes),
  runtime_metrics_sha256: sha256(runtimeMetricsBytes),
  shell_api_sha256: sha256(shellApiBytes),
  shell_view_model_sha256: sha256(shellViewModelBytes),
  settings_model_sha256: sha256(settingsModelBytes),
  sidebar_model_sha256: sha256(sidebarModelBytes),
  site_controls_model_sha256: sha256(siteControlsModelBytes),
  tab_controller_sha256: sha256(tabControllerBytes),
  tab_model_sha256: sha256(tabModelBytes),
  test_run_request_sha256: sha256(testRunRequestBytes),
  test_runner_model_sha256: sha256(testRunnerModelBytes),
  vault_model_sha256: sha256(vaultModelBytes),
  virtual_list_model_sha256: sha256(virtualListModelBytes),
  window_controls_sha256: sha256(windowControlsBytes),
  html_sha256: sha256(htmlBytes),
  shell_data_sha256: sha256(shellDataBytes),
  test_results_sha256: sha256(testResultsBytes),
  package_json_sha256: sha256(packageJsonBytes),
  package_lock_sha256: packageLockBytes ? sha256(packageLockBytes) : null,
};

await mkdir(dist, { recursive: true });
await copyFile(html, htmlOutput);
await copyFile(shellData, resolve(dist, "shell-data.json"));
await copyFile(testResults, testResultsOutput);
await rm(resolve(dist, "brand"), { recursive: true, force: true });
await cp(brandAssets.outputDir, resolve(dist, "brand"), { recursive: true });
await rm(resolve(dist, "chunks"), { recursive: true, force: true });
await rm(resolve(dist, "nova-shell.js.map"), { force: true });
await rm(resolve(dist, "nova-full.js.map"), { force: true });

const { build, analyzeMetafile } = await import("esbuild");
const buildOptions = {
  // Resolve dependencies from this package boundary. The Nova source is
  // intentionally outside the package and remains versioned canonical input.
  absWorkingDir: here,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  sourcemap: true,
  metafile: true,
  legalComments: "none",
  define: {
    "process.env.NODE_ENV": '"production"',
    __TURING_NOVA_SOURCE_SHA256__: JSON.stringify(sourceHash),
    __TURING_NOVA_TOKENS_SHA256__: JSON.stringify(tokens.source_sha256),
  },
  alias: {
    react: resolve(here, "node_modules/preact/compat"),
    "react-dom": resolve(here, "node_modules/preact/compat"),
    "lucide-react": lucideShim,
  },
  logLevel: "warning",
};
const entryResult = await build({
  ...buildOptions,
  entryPoints: [entry],
  outfile: output,
});
const fullResult = await build({
  ...buildOptions,
  entryPoints: [fullShell],
  outfile: fullOutput,
});

const outputStats = await statOptional(output);
const fullOutputStats = await statOptional(fullOutput);
const outputs = {
  ...entryResult.metafile.outputs,
  ...fullResult.metafile.outputs,
};
const outputBytes = Object.values(outputs).reduce((sum, item) => sum + item.bytes, 0);
const metadata = {
  generated_by: GENERATED_BY,
  build_cache: {
    schema_version: CACHE_SCHEMA,
  },
  source_path: "docs/ui-runtime/design-lab/turing-nova-design-source.jsx",
  source_sha256: sourceHash,
  source_bytes: sourceBytes.length,
  source_lines: sourceText.replace(/\r?\n$/, "").split(/\r?\n/).length,
  compiler: "esbuild 0.28.1",
  runtime: "preact 10.29.7 via preact/compat",
  icons: "lucide-preact 1.25.0",
  design_tokens: {
    path: "design/tokens.json",
    schema_version: tokens.schema_version,
    source_sha256: tokens.source_sha256,
  },
  brand: {
    product_name: brandAssets.product_name,
    app_id: brandAssets.app_id,
    source: "apps/nova-shell/src/brand/nova-brand.json",
    source_sha256: brandAssets.source_sha256,
    assets_manifest: "apps/nova-shell/src/brand/generated/brand-assets.json",
  },
  input_stats: await inputStats(),
  input_fingerprints: inputFingerprints,
  entry_output_bytes: outputStats?.size ?? 0,
  full_output_bytes: fullOutputStats?.size ?? 0,
  output_bytes: outputBytes,
  bundle_inputs: [...new Set([...Object.keys(entryResult.metafile.inputs), ...Object.keys(fullResult.metafile.inputs)])].sort(),
  bundle_outputs: Object.keys(outputs).sort(),
};

await writeFile(metadataFile, `${JSON.stringify(metadata, null, 2)}\n`);

if (check) {
  const analysis = await analyzeMetafile(fullResult.metafile, { verbose: false });
  if (!analysis.includes("preact")) {
    throw new Error("Nova bundle does not contain the expected Preact runtime");
  }
  if (!analysis.includes("turing-nova-design-source.jsx")) {
    throw new Error("Nova bundle does not contain the canonical source artifact");
  }
  if (metadata.design_tokens.source_sha256 !== metadata.source_sha256) {
    throw new Error("Nova bundle metadata has stale design-token provenance");
  }
  if (!metadata.bundle_outputs.some((outputPath) => outputPath.endsWith("nova-full.js"))) {
    throw new Error("Nova bundle did not produce the full shell chunk");
  }
}

process.stdout.write(
  `Nova shell built: ${metadata.output_bytes} bytes total, entry ${metadata.entry_output_bytes} bytes, full ${metadata.full_output_bytes} bytes, source ${sourceHash}\n`,
);
