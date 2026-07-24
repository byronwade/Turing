import { instantAnswer } from "./command-palette-model.js";

export const DEFAULT_DEVTOOLS_LOGS = Object.freeze([
  Object.freeze(["info", "Nova shell ready in 212 ms", "boot.js:12"]),
  Object.freeze(["log", "session restored - 6 tabs", "session.js:41"]),
  Object.freeze(["warn", "prefers-reduced-motion: honoring user setting", "motion.js:8"]),
  Object.freeze(["error", "tracker.js blocked by Shield", "shield:1"]),
  Object.freeze(["log", "route -> /nova/team", "router.js:77"]),
]);

export const DEVTOOLS_CAUSAL_QUESTIONS = Object.freeze([
  Object.freeze(["Why did github.com sleep?", Object.freeze(["inactive 22 min", "policy: freeze after 20 min unless protected", "no audio - no unsaved form - no capture", "frozen - 210 MB reclaimed - restore: exact"])]),
  Object.freeze(["Why was tracker.js blocked?", Object.freeze(["request matched Shield list EasyPrivacy", "project policy: Work blocks trackers strictly", "blocked before DNS - 0 bytes sent"])]),
  Object.freeze(["Who retains this 312 MB?", Object.freeze(["linear.app renderer", "214 MB DOM + 61 MB JS heap + 37 MB images", "grows 2 MB/min: detached nodes in board view", "suggested: report to site - freeze reclaims 78%"])]),
  Object.freeze(["Which task delayed my click?", Object.freeze(["input arrived 14:02:11.220", "main thread busy 180 ms: applyDiscount (cart.js:9)", "policy hint: long task > 50 ms - split or defer"])]),
  Object.freeze(["Where did replay diverge?", Object.freeze(["deterministic replay of session #41", "step 14: Date.now() differed (frozen in replay)", "diff exported - reduced test generated (12 lines)"])]),
]);

export const DEVTOOLS_DOM_TREE = Object.freeze([
  Object.freeze([0, "html", 'lang="en"']),
  Object.freeze([1, "head", null]),
  Object.freeze([1, "body", 'class="page dark"']),
  Object.freeze([2, "nav", 'class="topnav"']),
  Object.freeze([3, "a", 'class="logo" href="/"', "Nova"]),
  Object.freeze([2, "main", 'class="hero"', null, true]),
  Object.freeze([3, "h1", 'class="title"', "Browse without the browser."]),
  Object.freeze([3, "p", 'class="sub"', "One bar. One keystroke. Nothing else."]),
  Object.freeze([3, "button", 'class="cta" data-track="hero"', "Get Nova"]),
  Object.freeze([2, "footer", 'class="foot"']),
]);

export const DEVTOOLS_NETWORK_ROWS = Object.freeze([
  Object.freeze(["document", "shell.html", 200, "12.4 kB", 82, 2, 10, "#7aa7ff"]),
  Object.freeze(["fetch", "session", 200, "1.2 kB", 34, 8, 22, "#2e8dff"]),
  Object.freeze(["script", "app.js", 200, "84.1 kB", 130, 14, 30, "#c792ea"]),
  Object.freeze(["css", "tokens.css", 200, "6.3 kB", 48, 18, 12, "#7ee2a8"]),
  Object.freeze(["img", "hero.avif", 200, "121 kB", 210, 26, 60, "#ffb86b"]),
  Object.freeze(["fetch", "vitals", 200, "0.4 kB", 22, 40, 8, "#2e8dff"]),
  Object.freeze(["script", "tracker.js", 0, "0 B", 0, 44, 4, "#ff6b6b"]),
  Object.freeze(["font", "geist-mono.woff2", 200, "31 kB", 96, 48, 28, "#e2c08d"]),
  Object.freeze(["img", "grid.svg", 200, "2.1 kB", 18, 60, 6, "#ffb86b"]),
  Object.freeze(["fetch", "prefs", 304, "0.2 kB", 12, 74, 5, "#2e8dff"]),
  Object.freeze(["script", "analytics.js", 0, "0 B", 0, 80, 4, "#ff6b6b"]),
  Object.freeze(["doc", "favicon.svg", 200, "0.9 kB", 9, 92, 4, "#7aa7ff"]),
]);

export const DEVTOOLS_SOURCE_CODE = Object.freeze([
  "import { cart } from \"./state\";",
  "",
  "export function applyDiscount(code) {",
  "  const rules = cart.rules ?? [];",
  "  const match = rules.find((r) => r.code === code);",
  "  if (!match) return { valid: false };",
  "",
  "  const total = cart.subtotal * (1 - match.pct);",
  "  cart.total = round(total);",
  "  emit(\"cart:update\", cart);",
  "  return { valid: true, total: cart.total };",
  "}",
  "",
  "function round(n) {",
  "  return Math.round(n * 100) / 100;",
  "}",
]);

const COMMAND_TYPES = Object.freeze({
  close: "devtools.close",
  export: "devtools.diagnostic.export",
  evaluate: "devtools.console.evaluate",
  record: "devtools.record",
  replay: "devtools.replay",
  resize: "devtools.resize",
  selectNetwork: "devtools.network.select",
  selectTab: "devtools.tab.select",
});

function compactPayload(payload) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );
}

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function parseSizeKb(value) {
  const text = safeText(value).toLowerCase();
  const amount = Number.parseFloat(text);
  if (!Number.isFinite(amount)) return 0;
  if (text.includes("mb")) return amount * 1024;
  if (text.includes("kb")) return amount;
  if (text.includes(" b")) return amount / 1024;
  return amount;
}

export function evaluateDevtoolsConsole(query = "") {
  const input = safeText(query).slice(0, 256);
  if (!input) return { accepted: false, input: "", result: "" };
  const answer = instantAnswer(input);
  return {
    accepted: true,
    input,
    result: answer && answer.type === "answer" ? answer.text : "undefined",
  };
}

export function appendDevtoolsEvaluation(logs = [], query = "") {
  const evaluation = evaluateDevtoolsConsole(query);
  if (!evaluation.accepted) return { logs, evaluation };
  return {
    logs: [...logs, ["echo", evaluation.input, ""], ["result", evaluation.result, ""]],
    evaluation,
  };
}

export function buildDevtoolsNetworkView(rows = DEVTOOLS_NETWORK_ROWS, selectedIndex = 0) {
  const selected = rows[Math.min(Math.max(0, selectedIndex), Math.max(0, rows.length - 1))] || null;
  const blocked = rows.filter((row) => row[2] === 0).length;
  const transferredKb = rows.reduce((sum, row) => sum + parseSizeKb(row[3]), 0);
  const finishMs = rows.reduce((max, row) => Math.max(max, Number(row[4]) || 0), 0);
  return {
    rows,
    selected,
    selectedIndex: selected ? rows.indexOf(selected) : -1,
    summary: {
      requests: rows.length,
      blocked,
      transferredKb: Number(transferredKb.toFixed(1)),
      finishMs,
      label: `${rows.length} requests - ${Number(transferredKb.toFixed(1))} kB transferred - Finish ${finishMs} ms - ${blocked} blocked by Shield`,
    },
  };
}

export function buildDevtoolsDiagnosticBundle({ logs = [], networkRows = DEVTOOLS_NETWORK_ROWS, selectedTab = "console" } = {}) {
  const network = buildDevtoolsNetworkView(networkRows);
  return {
    schema_version: 1,
    selected_tab: safeText(selectedTab, "console"),
    console: {
      messages: logs.length,
      counts: logs.reduce((counts, row) => {
        const level = safeText(row[0], "log");
        counts[level] = (counts[level] || 0) + 1;
        return counts;
      }, {}),
    },
    network: network.summary,
    privacy: {
      raw_payloads: false,
      cookies: false,
      passwords: false,
      form_values: false,
    },
  };
}

export function buildDevtoolsCommand(action, detail = {}) {
  const commandType = COMMAND_TYPES[action] || "devtools.mark";
  return {
    commandType,
    payload: compactPayload({
      action: safeText(action, "mark"),
      tab: safeText(detail.tab),
      id: detail.id ?? null,
      query_length: safeText(detail.query).length || undefined,
      tall: typeof detail.tall === "boolean" ? detail.tall : undefined,
      safe_bundle: detail.safeBundle ? true : undefined,
      bundle: detail.bundle,
    }),
  };
}
