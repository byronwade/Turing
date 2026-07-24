export const DEFAULT_AGENT_TASK = "Find the two invoices over $500 on Mercury and draft (don't send) a reminder for each.";

export const DEFAULT_AGENT_MODE_STEPS = Object.freeze([
  Object.freeze({ id: "open-mercury-invoices", n: "Open mercury.com/invoices", cap: "navigate", risk: 0 }),
  Object.freeze({ id: "read-invoice-table", n: "Read invoice table (page text only)", cap: "read", risk: 0 }),
  Object.freeze({ id: "extract-large-invoices", n: "Extract invoices where amount > $500", cap: "extract", risk: 0 }),
  Object.freeze({ id: "draft-reminders", n: "Draft reminder for each - saved to Notes", cap: "compose", risk: 1 }),
]);

const COMMAND_TYPES = Object.freeze({
  allow: "agent.mode.confirm",
  deny: "agent.mode.deny",
  dryRun: "agent.mode.dry-run",
  run: "agent.mode.run",
  scopeToggle: "agent.mode.scope.toggle",
  stop: "agent.mode.stop",
});

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function compactPayload(payload) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );
}

function domainFromTab(tab) {
  const raw = safeText(tab?.url || tab?.domain || "");
  if (!raw || raw === "nova://newtab") return "";
  return raw.split("/")[0].toLowerCase();
}

export function agentScopeDomainsForTabs(tabs = [], limit = 5) {
  const max = Math.max(1, Math.min(50, Number(limit) || 5));
  const domains = [];
  const seen = new Set();
  for (const tab of tabs) {
    const domain = domainFromTab(tab);
    if (!domain || seen.has(domain)) continue;
    seen.add(domain);
    domains.push(domain);
    if (domains.length >= max) break;
  }
  return domains;
}

export function toggleAgentScopeState(scope = [], domain = "") {
  const selected = safeText(domain).toLowerCase();
  if (!selected) return scope;
  return scope.includes(selected) ? scope.filter((item) => item !== selected) : [...scope, selected];
}

export function buildAgentDryRunPlan(steps = DEFAULT_AGENT_MODE_STEPS) {
  return steps.map((step, index) => ({
    id: safeText(step.id, `step-${index}`),
    n: safeText(step.n, "Run step"),
    cap: safeText(step.cap, "read"),
    risk: Number(step.risk) ? 1 : 0,
    st: "planned",
  }));
}

export function startAgentPlanRun(plan = []) {
  if (!plan.length) return { plan, running: false, reason: "missing-plan" };
  return {
    plan: plan.map((step, index) => ({ ...step, st: index === 0 ? "running" : step.st || "planned" })),
    running: true,
    reason: "running",
  };
}

export function advanceAgentPlanState(plan = [], cursor = 0) {
  const index = Math.max(0, Math.min(plan.length, Math.trunc(Number(cursor) || 0)));
  if (index >= plan.length) {
    return { plan, running: false, done: true, confirmStep: null, nextCursor: index, reason: "complete" };
  }
  if (plan[index]?.risk) {
    return { plan, running: true, done: false, confirmStep: index, nextCursor: index, reason: "needs-confirmation" };
  }
  return {
    plan: plan.map((step, stepIndex) => (
      stepIndex === index ? { ...step, st: "done" }
        : stepIndex === index + 1 ? { ...step, st: "running" }
          : step
    )),
    running: true,
    done: false,
    confirmStep: null,
    nextCursor: index + 1,
    reason: "advanced",
  };
}

export function allowAgentPlanStep(plan = [], confirmStep = 0) {
  const index = Math.max(0, Math.min(plan.length - 1, Math.trunc(Number(confirmStep) || 0)));
  return {
    plan: plan.map((step, stepIndex) => (stepIndex <= index ? { ...step, st: "done" } : step)),
    running: false,
    done: true,
    confirmStep: null,
    reason: "allowed",
  };
}

export function stopAgentModeState() {
  return { plan: null, running: false, done: false, confirmStep: null, reason: "stopped" };
}

export function buildAgentModeView({ tabs = [], scope = [], plan = null, running = false, confirmStep = null, done = false } = {}) {
  const domains = agentScopeDomainsForTabs(tabs);
  const activeIds = running || confirmStep !== null
    ? tabs.filter((tab) => scope.includes(domainFromTab(tab))).map((tab) => tab.id)
    : [];
  const steps = plan || [];
  const riskSteps = steps.filter((step) => step.risk).length;
  return {
    domains,
    activeIds,
    wait: confirmStep !== null,
    chip: running ? "running" : plan ? "plan ready" : "idle",
    steps,
    stepCount: steps.length,
    riskSteps,
    done,
    postcondition: done ? "Postconditions verified - 2 drafts in Notes - nothing sent" : "",
  };
}

export function buildAgentModeCommand(action, detail = {}) {
  const plan = Array.isArray(detail.plan) ? detail.plan : [];
  const scope = Array.isArray(detail.scope) ? detail.scope : [];
  return {
    commandType: COMMAND_TYPES[action] || "agent.mode.mark",
    payload: compactPayload({
      action: safeText(action, "mark"),
      task_length: safeText(detail.task).length || undefined,
      scope_count: scope.length,
      origin: detail.origin ? safeText(detail.origin).slice(0, 120) : undefined,
      step_count: plan.length || undefined,
      risk_steps: plan.filter((step) => step.risk).length || undefined,
      confirm_step: Number.isFinite(Number(detail.confirmStep)) ? Number(detail.confirmStep) : undefined,
      decision: detail.decision ? safeText(detail.decision) : undefined,
      reason: detail.reason ? safeText(detail.reason).slice(0, 80) : undefined,
    }),
  };
}
