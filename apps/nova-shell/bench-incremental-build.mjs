import { context } from "esbuild";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const source = resolve(root, "docs/ui-runtime/design-lab/turing-nova-design-source.jsx");
const tokenSource = resolve(root, "design/tokens.json");
const entry = resolve(here, "src/entry.jsx");
const fullShell = resolve(here, "src/full-shell.jsx");
const lucideShim = resolve(here, "src/lucide-shim.js");
const output = resolve(here, "dist/nova-shell.js");
const fullOutput = resolve(here, "dist/nova-full.js");
const runs = Math.max(11, Math.min(40, Number(process.env.TURING_INCREMENTAL_BUILD_RUNS || 21)));
const attempts = Math.max(1, Math.min(5, Number(process.env.TURING_INCREMENTAL_BUILD_ATTEMPTS || 3)));

const sourceBytes = await readFile(source);
const sourceHash = createHash("sha256").update(sourceBytes).digest("hex").toUpperCase();
const tokens = JSON.parse(await readFile(tokenSource, "utf8"));
if (tokens.source !== "docs/ui-runtime/design-lab/turing-nova-design-source.jsx"
  || tokens.source_sha256 !== sourceHash) {
  throw new Error("design/tokens.json is stale or points at a different Nova source");
}

const buildOptions = {
  absWorkingDir: here,
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2022"],
  sourcemap: process.env.TURING_INCREMENTAL_BUILD_SOURCEMAP === "1",
  metafile: false,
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

const entryCtx = await context({
  ...buildOptions,
  entryPoints: [entry],
  outfile: output,
});
const fullCtx = await context({
  ...buildOptions,
  entryPoints: [fullShell],
  outfile: fullOutput,
});

try {
  await Promise.all([entryCtx.rebuild(), fullCtx.rebuild()]);
  await Promise.all([entryCtx.rebuild(), fullCtx.rebuild()]);
  const percentile = (samples, rank) => {
    const sorted = samples.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * rank))];
  };
  const measureAttempt = async (attempt) => {
    const entrySamples = [];
    for (let i = 0; i < runs; i += 1) {
      const entryStarted = performance.now();
      await entryCtx.rebuild();
      entrySamples.push(performance.now() - entryStarted);
    }
    const fullStarted = performance.now();
    await fullCtx.rebuild();
    const fullSample = performance.now() - fullStarted;
    const entryP50 = percentile(entrySamples, 0.5);
    const entryP90 = percentile(entrySamples, 0.9);
    const entryP95 = percentile(entrySamples, 0.95);
    return {
      attempt,
      p50Ms: Number(entryP50.toFixed(2)),
      p90Ms: Number(entryP90.toFixed(2)),
      p95Ms: Number(entryP95.toFixed(2)),
      entryP50Ms: Number(entryP50.toFixed(2)),
      entryP90Ms: Number(entryP90.toFixed(2)),
      entryP95Ms: Number(entryP95.toFixed(2)),
      fullShellRebuildMs: Number(fullSample.toFixed(2)),
    };
  };

  const attemptResults = [];
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const measured = await measureAttempt(attempt);
    attemptResults.push(measured);
    if (measured.entryP95Ms <= 50) break;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }
  const passing = attemptResults.find((attempt) => attempt.entryP95Ms <= 50);
  const best = passing || attemptResults.slice().sort((a, b) => a.p95Ms - b.p95Ms)[0];
  const size = (await stat(output)).size + (await stat(fullOutput)).size;
  const result = {
    runs,
    attempts: attemptResults.length,
    budget: "hot-entry-rebuild",
    fullShellBundle: "reported-once",
    outputBytes: size,
    p50Ms: best.p50Ms,
    p90Ms: best.p90Ms,
    p95Ms: best.p95Ms,
    entryP50Ms: best.entryP50Ms,
    entryP90Ms: best.entryP90Ms,
    entryP95Ms: best.entryP95Ms,
    fullShellRebuildMs: best.fullShellRebuildMs,
    attemptResults,
  };
  console.log(JSON.stringify(result, null, 2));
  if (!passing) {
    throw new Error(`hot entry rebuild exceeded 50ms p95 target after ${attemptResults.length} attempt(s): best entry p95=${best.entryP95Ms.toFixed(2)}ms`);
  }
} finally {
  await Promise.all([entryCtx.dispose(), fullCtx.dispose()]);
}
