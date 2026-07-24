import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  normalizeProductionCredentialState,
  validateProductionReleaseGate,
} from "./src/production-release-gate-model.js";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const args = new Map(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.split("=");
  return [key.replace(/^--/, ""), rest.join("=") || "true"];
}));

const output = resolve(root, args.get("output") || "dist-desktop/production-release-gate.json");
const testResultsPath = resolve(root, args.get("test-results") || "apps/nova-shell/src/test-results.json");
const windowsSnapshotPath = resolve(root, args.get("windows-snapshot") || "dist-desktop/windows-release-production-readiness.json");
const macosSnapshotPath = resolve(root, args.get("macos-snapshot") || "dist-desktop/macos-release-production-readiness.json");
const workflowPath = resolve(root, args.get("workflow") || ".github/workflows/desktop-host-build.yml");
const macosWorkflowReady = args.has("macos-workflow-ready")
  ? args.get("macos-workflow-ready") === "true"
  : existsSync(workflowPath);

async function readJson(path) {
  return JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, ""));
}

async function readOptionalJson(path) {
  try {
    return await readJson(path);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

const snapshots = [
  await readOptionalJson(windowsSnapshotPath),
  await readOptionalJson(macosSnapshotPath),
].filter(Boolean);
const testResults = await readJson(testResultsPath);
const credentials = normalizeProductionCredentialState(process.env);
const gate = validateProductionReleaseGate({
  snapshots,
  credentials,
  testResults,
  macosWorkflowReady,
});
const report = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  production_ready: gate.productionReady,
  gate,
  evidence: {
    windows_snapshot: existsSync(windowsSnapshotPath) ? relative(root, windowsSnapshotPath).replaceAll("\\", "/") : null,
    macos_snapshot: existsSync(macosSnapshotPath) ? relative(root, macosSnapshotPath).replaceAll("\\", "/") : null,
    test_results: relative(root, testResultsPath).replaceAll("\\", "/"),
    workflow: existsSync(workflowPath) ? relative(root, workflowPath).replaceAll("\\", "/") : null,
  },
};

await writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify({
  output,
  productionReady: gate.productionReady,
  issueCount: gate.issueCount,
  ownerActionCount: gate.ownerActions.length,
  ownerActions: gate.ownerActions.map((item) => item.id),
}, null, 2));
if (args.has("fail-on-blocked") && !gate.productionReady) process.exit(1);
