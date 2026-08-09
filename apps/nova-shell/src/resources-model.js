export const DEFAULT_RESOURCE_ROWS = Object.freeze([
  Object.freeze({ id: "work-linear", own: "Work - linear.app", kind: "tab", mem: 312, cpu: 4.1, gpu: 18, net: "2.1 KB/s", st: "active", why: null, prot: Object.freeze(["unsaved form"]) }),
  Object.freeze({ id: "work-mercury", own: "Work - mercury.com", kind: "tab", mem: 188, cpu: 0.4, gpu: 0, net: "-", st: "active", why: null, prot: Object.freeze([]) }),
  Object.freeze({ id: "work-github", own: "Work - github.com", kind: "tab", mem: 96, cpu: 0, gpu: 0, net: "-", st: "frozen", why: "inactive 22 min - saves 210 MB - restore: exact scroll, ~instant", prot: Object.freeze([]) }),
  Object.freeze({ id: "agent-12", own: "Work - agent task #12", kind: "agent", mem: 74, cpu: 1.2, gpu: 0, net: "0.3 KB/s", st: "active", why: null, prot: Object.freeze([]), ai: "8.2k tokens - $0.03 - claude - 240 ms p50" }),
  Object.freeze({ id: "shield-plugin", own: "Shield (plug-in)", kind: "plugin", mem: 22, cpu: 0.1, gpu: 0, net: "-", st: "active", why: null, prot: Object.freeze([]) }),
  Object.freeze({ id: "personal-youtube", own: "Personal - youtube.com", kind: "tab", mem: 401, cpu: 2.0, gpu: 34, net: "1.4 MB/s", st: "protected", why: null, prot: Object.freeze(["audio playing"]) }),
  Object.freeze({ id: "browser-ui", own: "Browser UI", kind: "ui", mem: 138, cpu: 0.8, gpu: 12, net: "-", st: "active", why: null, prot: Object.freeze([]) }),
  Object.freeze({ id: "shared-gpu", own: "Shared GPU service", kind: "svc", mem: 89, cpu: 0.2, gpu: 22, net: "-", st: "active", why: null, prot: Object.freeze([]) }),
]);

const COMMAND_TYPES = Object.freeze({
  freezeIdle: "resources.freeze-idle",
  select: "resources.owner.select",
  toggleFreeze: "resources.freeze.toggle",
});

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function safeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function compactPayload(payload) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );
}

export function normalizeResourceRow(row = {}, index = 0) {
  const mem = Math.max(0, Math.round(safeNumber(row.mem)));
  const cpu = Math.max(0, Number(safeNumber(row.cpu).toFixed(1)));
  const gpu = Math.max(0, Math.round(safeNumber(row.gpu)));
  const prot = Array.isArray(row.prot) ? row.prot.map((item) => safeText(item)).filter(Boolean).slice(0, 4) : [];
  const state = safeText(row.st, "active");
  return {
    id: safeText(row.id, `resource-${index}`),
    own: safeText(row.own, "Unknown owner").slice(0, 120),
    kind: safeText(row.kind, "tab").slice(0, 32),
    mem,
    cpu,
    gpu,
    net: safeText(row.net, "-").slice(0, 32),
    st: state,
    why: row.why ? safeText(row.why).slice(0, 180) : null,
    prot,
    ai: row.ai ? safeText(row.ai).slice(0, 160) : undefined,
  };
}

export function buildResourceTruthView(rows = DEFAULT_RESOURCE_ROWS, options = {}) {
  const rowLimit = Math.max(1, Math.min(1000, Number(options.rowLimit || 240)));
  const normalized = rows.map(normalizeResourceRow);
  let totalMemory = 0;
  let totalCpu = 0;
  let totalGpu = 0;
  let frozenOwners = 0;
  let protectedOwners = 0;
  let agentOwners = 0;
  for (const row of normalized) {
    totalMemory += row.mem;
    totalCpu += row.cpu;
    totalGpu += row.gpu;
    if (row.st === "frozen") frozenOwners += 1;
    if (row.prot.length > 0 || row.st === "protected") protectedOwners += 1;
    if (row.kind === "agent") agentOwners += 1;
  }
  const selectedIndex = normalized.length
    ? Math.min(Math.max(0, Number(options.selectedIndex ?? 0)), normalized.length - 1)
    : -1;
  return {
    rows: normalized.slice(0, rowLimit),
    totalRows: normalized.length,
    renderedRows: Math.min(normalized.length, rowLimit),
    truncated: normalized.length > rowLimit,
    selectedIndex,
    selected: selectedIndex >= 0 ? normalized[selectedIndex] : null,
    totalMemory,
    totalCpu: Number(totalCpu.toFixed(1)),
    totalGpu,
    frozenOwners,
    protectedOwners,
    agentOwners,
    memoryGbLabel: `${(totalMemory / 1000).toFixed(1)} GB attributed`,
    footerLabel: `${normalized.length} owners - ${(totalMemory / 1000).toFixed(1)} GB attributed - ${frozenOwners} frozen - ${protectedOwners} protected`,
  };
}

export function toggleResourceFreezeState(rows = DEFAULT_RESOURCE_ROWS, index = 0) {
  const selectedIndex = Math.trunc(Number(index));
  if (!Number.isFinite(selectedIndex) || selectedIndex < 0 || selectedIndex >= rows.length) {
    return { rows, changed: false, reason: "missing-resource", row: null };
  }
  const row = normalizeResourceRow(rows[selectedIndex], selectedIndex);
  if (row.kind !== "tab") return { rows, changed: false, reason: "not-a-tab", row };
  if (row.st !== "frozen" && row.prot.length > 0) {
    return { rows, changed: false, reason: `protected:${row.prot[0]}`, row };
  }
  const nextState = row.st === "frozen" ? "active" : "frozen";
  const nextRow = {
    ...rows[selectedIndex],
    st: nextState,
    why: nextState === "frozen"
      ? `frozen by you - saves ${Math.round(row.mem * 0.7)} MB - restore: exact scroll, ~instant`
      : null,
  };
  const nextRows = rows.map((item, itemIndex) => (itemIndex === selectedIndex ? nextRow : item));
  return { rows: nextRows, changed: true, reason: nextState, row: normalizeResourceRow(nextRow, selectedIndex) };
}

export function buildResourceCommand(action, detail = {}) {
  const commandType = COMMAND_TYPES[action] || "resources.mark";
  return {
    commandType,
    payload: compactPayload({
      action: safeText(action, "mark"),
      id: detail.id ?? null,
      index: Number.isFinite(Number(detail.index)) ? Number(detail.index) : undefined,
      owner: detail.owner ? safeText(detail.owner).slice(0, 120) : undefined,
      state: detail.state ? safeText(detail.state) : undefined,
      changed: typeof detail.changed === "boolean" ? detail.changed : undefined,
      reason: detail.reason ? safeText(detail.reason).slice(0, 80) : undefined,
      total_memory_mb: Number.isFinite(Number(detail.totalMemory)) ? Math.round(Number(detail.totalMemory)) : undefined,
      owners: Number.isFinite(Number(detail.owners)) ? Math.round(Number(detail.owners)) : undefined,
    }),
  };
}
