export const AGENT_CAPABILITY_LEVELS = Object.freeze(["allow", "ask", "never"]);

export const AGENT_CAPABILITY_DEFS = Object.freeze([
  Object.freeze({ id: "read", label: "Read page content", description: "See what is on a page you have open", defaultLevel: "allow", consequence: false }),
  Object.freeze({ id: "nav", label: "Open and close tabs", description: "Move around on its own", defaultLevel: "allow", consequence: false }),
  Object.freeze({ id: "fill", label: "Fill forms", description: "Type into fields - you still press send", defaultLevel: "ask", consequence: true }),
  Object.freeze({ id: "creds", label: "Use saved passwords", description: "Unlock a site with your vault", defaultLevel: "ask", consequence: true }),
  Object.freeze({ id: "download", label: "Download files", description: "Save things to your machine", defaultLevel: "ask", consequence: true }),
  Object.freeze({ id: "post", label: "Submit and post", description: "Anything another person would see", defaultLevel: "ask", consequence: true }),
  Object.freeze({ id: "spend", label: "Spend money", description: "Checkouts, invoices, transfers", defaultLevel: "never", consequence: true }),
]);

const CAP_BY_ID = new Map(AGENT_CAPABILITY_DEFS.map((cap) => [cap.id, cap]));

export function normalizeAgentCapabilityLevel(level, fallback = "ask") {
  const value = String(level || "").toLowerCase();
  return AGENT_CAPABILITY_LEVELS.includes(value) ? value : fallback;
}

export function agentCapabilityDefault(id) {
  return CAP_BY_ID.get(String(id || ""))?.defaultLevel || "ask";
}

export function agentCapabilityLevel(caps = {}, id) {
  return normalizeAgentCapabilityLevel(caps[id], agentCapabilityDefault(id));
}

export function setAgentCapabilityState(caps = {}, id, level) {
  const def = CAP_BY_ID.get(String(id || ""));
  if (!def) return caps;
  const nextLevel = normalizeAgentCapabilityLevel(level, def.defaultLevel);
  const next = { ...caps };
  if (nextLevel === def.defaultLevel) delete next[def.id];
  else next[def.id] = nextLevel;
  return next;
}

export function buildAgentPermissionsView(caps = {}) {
  const rows = AGENT_CAPABILITY_DEFS.map((def) => ({
    ...def,
    level: agentCapabilityLevel(caps, def.id),
    options: AGENT_CAPABILITY_LEVELS,
  }));
  const consequential = rows.filter((row) => row.consequence);
  const freeToAct = consequential.filter((row) => row.level === "allow").length;
  return {
    rows,
    freeToAct,
    posture: freeToAct === 0 ? "ask-before-action" : "review-allowed-actions",
    headline: freeToAct === 0
      ? "Agents can look, but must ask before they act"
      : `${freeToAct} action${freeToAct === 1 ? "" : "s"} can happen without asking`,
    description: freeToAct === 0
      ? "The safe default. Reading and moving around is free; anything with a consequence stops for you."
      : "Review these - they will not stop to ask.",
  };
}

export function buildAgentPermissionCommand(id, level, caps = {}) {
  const def = CAP_BY_ID.get(String(id || ""));
  if (!def) {
    return { commandType: "agent.permission.set", payload: { accepted: false, reason: "unknown-capability" } };
  }
  const nextLevel = normalizeAgentCapabilityLevel(level, def.defaultLevel);
  return {
    commandType: "agent.permission.set",
    payload: {
      accepted: true,
      capability: def.id,
      level: nextLevel,
      previous_level: agentCapabilityLevel(caps, def.id),
      default_level: def.defaultLevel,
    },
  };
}

export function normalizeApprovalDecision(value) {
  return value === true || value === "approve" || value === "approved" ? "approved" : "denied";
}

export function buildApprovalDecisionCommand(approval = {}, decision) {
  const normalized = normalizeApprovalDecision(decision);
  return {
    commandType: "agent.approval.decide",
    payload: {
      decision: normalized,
      id: approval.id ?? null,
      agent: String(approval.agent || ""),
      capability: String(approval.cap || ""),
      site: String(approval.site || ""),
    },
  };
}

export function decideAgentApprovalState({ approvals = [], log = [], approval = {}, decision, nowId = Date.now() } = {}) {
  const normalized = normalizeApprovalDecision(decision);
  const nextApprovals = approvals.filter((item) => item.id !== approval.id);
  const logEntry = {
    id: nowId,
    t: "just now",
    agent: approval.agent,
    verb: normalized === "approved" ? `${approval.verb}ed` : "Blocked",
    target: approval.target,
    site: approval.site,
    status: normalized === "approved" ? "applied" : "blocked",
    detail: normalized === "approved"
      ? "You approved this once. It ran immediately and can still be undone."
      : "You denied this. The agent stopped and will not retry without asking.",
    diff: normalized === "approved" ? approval.diff || [] : [],
  };
  return {
    approvals: nextApprovals,
    log: [logEntry, ...log],
    logEntry,
    command: buildApprovalDecisionCommand(approval, normalized),
  };
}
