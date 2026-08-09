export const TEST_RUN_COMMANDS = new Set(["tests.run", "tests.run-category", "tests.run-all"]);

export function parseEngineTestRunRecord(line) {
  const prefix = "TURING_ENGINE_COMMAND\t";
  const start = String(line || "").indexOf(prefix);
  if (start < 0) return null;
  const fields = String(line).slice(start + prefix.length).split("\t");
  if (fields.length < 3 || fields[0] !== "1" || !TEST_RUN_COMMANDS.has(fields[1])) return null;
  let payload = {};
  try {
    payload = fields[2] ? JSON.parse(fields[2]) : {};
  } catch {
    return null;
  }
  return { type: fields[1], payload };
}

export function normalizeTestRunRequest(input) {
  if (!input || typeof input !== "object" || !TEST_RUN_COMMANDS.has(input.type)) return null;
  const payload = input.payload && typeof input.payload === "object" ? input.payload : {};
  if (input.type === "tests.run-all") return { type: input.type, payload: {} };
  if (input.type === "tests.run-category" && typeof payload.category === "string" && payload.category.trim()) {
    return { type: input.type, payload: { category: payload.category.trim() } };
  }
  if (input.type === "tests.run" && typeof payload.id === "string" && payload.id.trim()) {
    return { type: input.type, payload: { id: payload.id.trim() } };
  }
  return null;
}

export function selectTestsForRunRequest(catalog, request, { quickIds = null } = {}) {
  const normalized = normalizeTestRunRequest(request);
  if (!normalized) return { selected: [], mode: "invalid", reason: "invalid-request" };
  let selected = Array.isArray(catalog) ? catalog.slice() : [];
  if (quickIds) selected = selected.filter((test) => quickIds.has(test.id));
  if (normalized.type === "tests.run-category") {
    selected = selected.filter((test) => test.category === normalized.payload.category);
  }
  if (normalized.type === "tests.run") {
    selected = selected.filter((test) => test.id === normalized.payload.id);
  }
  return {
    selected,
    mode: normalized.type === "tests.run-all" ? "requested-all"
      : normalized.type === "tests.run-category" ? `requested-category:${normalized.payload.category}`
        : `requested-id:${normalized.payload.id}`,
    request: normalized,
    reason: selected.length ? "ok" : "no-matching-tests",
  };
}

export function extractJsonObjects(text = "") {
  const source = String(text || "");
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === "\"") {
        inString = false;
      }
      continue;
    }
    if (char === "\"") {
      inString = true;
      continue;
    }
    if (char === "{") {
      if (depth === 0) start = index;
      depth += 1;
      continue;
    }
    if (char === "}" && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        try {
          objects.push(JSON.parse(source.slice(start, index + 1)));
        } catch {
          // Non-JSON braces can appear in command output; ignore them.
        }
        start = -1;
      }
    }
  }
  return objects;
}

export function metricsForCommandOutput(output = "") {
  const candidates = extractJsonObjects(output);
  const shellStress = candidates.find((item) => item
    && item.kind === "shell-real-tabs"
    && Number.isFinite(Number(item.count))
    && Number.isFinite(Number(item.created))
    && Number.isFinite(Number(item.openMs))
    && Number.isFinite(Number(item.tabCount)));
  if (shellStress) {
    return {
      kind: "shell-real-tabs",
      count: Number(shellStress.count),
      created: Number(shellStress.created),
      actualNetwork: Number(shellStress.actualNetwork || 0),
      simulated: Number(shellStress.simulated || 0),
      openMs: Number(shellStress.openMs),
      tabCount: Number(shellStress.tabCount),
      visibleTabCount: Number(shellStress.visibleTabCount || 0),
      renderedTabChips: Number(shellStress.renderedTabChips || 0),
      browserAttachedLoads: Number(shellStress.browserAttachedLoads || 0),
      browserSuspendedTabs: Number(shellStress.browserSuspendedTabs || 0),
      tabsCreate: Number(shellStress.commandCounts?.tabsCreate || 0),
      tabsBulkCreate: Number(shellStress.commandCounts?.tabsBulkCreate || 0),
      browserLoadStart: Number(shellStress.commandCounts?.browserLoadStart || 0),
      browserLoadBatchStart: Number(shellStress.commandCounts?.browserLoadBatchStart || 0),
      tabCommands: Number(shellStress.commandCounts?.tabCommands || shellStress.created || 0),
      loadStartCommands: Number(shellStress.commandCounts?.loadStartCommands || shellStress.created || 0),
      commandMode: String(shellStress.commandMode || ""),
    };
  }
  const stress = candidates.find((item) => item
    && Number.isFinite(Number(item.count))
    && Number.isFinite(Number(item.contexts))
    && Number.isFinite(Number(item.ok))
    && Number.isFinite(Number(item.failed))
    && Number.isFinite(Number(item.totalMs)));
  if (!stress) return null;
  return {
    kind: "real-tabs",
    count: Number(stress.count),
    contexts: Number(stress.contexts),
    ok: Number(stress.ok),
    failed: Number(stress.failed),
    totalMs: Number(stress.totalMs),
    p50Ms: Number.isFinite(Number(stress.p50Ms)) ? Number(stress.p50Ms) : null,
    p95Ms: Number.isFinite(Number(stress.p95Ms)) ? Number(stress.p95Ms) : null,
    mode: String(stress.mode || ""),
    profile: String(stress.profile || ""),
  };
}

export function summarizeReportResults(results = []) {
  const rows = Array.isArray(results) ? results : [];
  return {
    total: rows.length,
    passed: rows.filter((result) => result?.status === "passed").length,
    failed: rows.filter((result) => result?.status === "failed").length,
    skipped: rows.filter((result) => result?.status === "skipped").length,
    duration_ms: rows.reduce((sum, result) => sum + (Number(result?.duration_ms) || 0), 0),
  };
}

export function normalizeSourceSha256(value) {
  const text = String(value || "").trim().toUpperCase();
  return /^[A-F0-9]{64}$/.test(text) ? text : "";
}

export function inferSourceSha256FromResult(result) {
  const direct = normalizeSourceSha256(result?.source_sha256);
  if (direct) return direct;
  const text = String(result?.output_tail || "");
  const match = text.match(/(?:source|sha256=)\s*([A-Fa-f0-9]{64})/);
  return normalizeSourceSha256(match?.[1]);
}

export function sourceStatusForResult(result, currentSourceSha256) {
  const current = normalizeSourceSha256(currentSourceSha256);
  const resultSource = inferSourceSha256FromResult(result);
  if (!current) return "unknown";
  if (!resultSource) return "unknown";
  return resultSource === current ? "current" : "stale";
}

export function summarizeSourceFreshness(results = [], currentSourceSha256 = "") {
  const rows = Array.isArray(results) ? results : [];
  const current = normalizeSourceSha256(currentSourceSha256);
  const summary = {
    current_source_sha256: current || null,
    current: 0,
    stale: 0,
    unknown: 0,
  };
  for (const result of rows) {
    const status = sourceStatusForResult(result, current);
    summary[status] += 1;
  }
  return summary;
}

export function annotateResultsWithSourceFreshness(results = [], currentSourceSha256 = "") {
  const current = normalizeSourceSha256(currentSourceSha256);
  return (Array.isArray(results) ? results : []).map((result) => ({
    ...result,
    source_sha256: inferSourceSha256FromResult(result) || result?.source_sha256 || null,
    source_status: sourceStatusForResult(result, current),
  }));
}

export function finalizeTestReportSource(report = {}, currentSourceSha256 = report?.source_sha256) {
  const source = normalizeSourceSha256(currentSourceSha256);
  const results = annotateResultsWithSourceFreshness(report.results, source);
  return {
    ...report,
    source_sha256: source || null,
    source_freshness: summarizeSourceFreshness(results, source),
    summary: summarizeReportResults(results),
    results,
  };
}

export function mergedReportMode(mode = "unknown") {
  const parts = String(mode || "unknown")
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => part !== "merge");
  return `${parts[0] || "unknown"}+merge`;
}

export function mergeTestReports(previous = null, incoming = null) {
  if (!incoming || typeof incoming !== "object") return previous;
  const source = normalizeSourceSha256(incoming.source_sha256 || previous?.source_sha256);
  if (!previous || typeof previous !== "object") {
    return finalizeTestReportSource({
      ...incoming,
      mode: mergedReportMode(incoming.mode),
      results: Array.isArray(incoming.results) ? incoming.results : [],
    }, source);
  }
  const rowsById = new Map();
  for (const result of previous.results || []) {
    if (result?.id) rowsById.set(result.id, result);
  }
  for (const result of incoming.results || []) {
    if (result?.id) rowsById.set(result.id, result);
  }
  const mergedResults = [...rowsById.values()];
  return finalizeTestReportSource({
    ...previous,
    source_sha256: source || previous.source_sha256 || null,
    updated: incoming.updated || previous.updated,
    mode: mergedReportMode(incoming.mode || previous.mode),
    results: mergedResults,
  }, source);
}
