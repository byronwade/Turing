import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_AGENT_MODE_STEPS,
  DEFAULT_AGENT_TASK,
  advanceAgentPlanState,
  agentScopeDomainsForTabs,
  allowAgentPlanStep,
  buildAgentDryRunPlan,
  buildAgentModeCommand,
  buildAgentModeView,
  startAgentPlanRun,
  stopAgentModeState,
  toggleAgentScopeState,
} from "./src/agent-mode-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("default agent task and plan preserve typed powers and risk gates", () => {
  assert.ok(DEFAULT_AGENT_TASK.includes("Mercury"));
  const plan = buildAgentDryRunPlan();
  assert.equal(plan.length, DEFAULT_AGENT_MODE_STEPS.length);
  assert.deepEqual(plan.map((step) => step.st), ["planned", "planned", "planned", "planned"]);
  assert.deepEqual(plan.map((step) => step.cap), ["navigate", "read", "extract", "compose"]);
  assert.equal(plan.filter((step) => step.risk).length, 1);
});

test("scope domains dedupe tabs and scope toggles are stable", () => {
  const tabs = [
    { id: 1, url: "nova://newtab" },
    { id: 2, url: "Mercury.com/invoices" },
    { id: 3, url: "mercury.com/dashboard" },
    { id: 4, url: "linear.app/team" },
  ];
  assert.deepEqual(agentScopeDomainsForTabs(tabs), ["mercury.com", "linear.app"]);
  assert.deepEqual(toggleAgentScopeState(["mercury.com"], "linear.app"), ["mercury.com", "linear.app"]);
  assert.deepEqual(toggleAgentScopeState(["mercury.com"], "mercury.com"), []);
});

test("run progression stops at consequential steps until confirmed", () => {
  let plan = buildAgentDryRunPlan();
  const started = startAgentPlanRun(plan);
  assert.equal(started.running, true);
  assert.equal(started.plan[0].st, "running");
  plan = started.plan;

  let advanced = advanceAgentPlanState(plan, 0);
  assert.equal(advanced.reason, "advanced");
  assert.equal(advanced.nextCursor, 1);
  plan = advanced.plan;
  advanced = advanceAgentPlanState(plan, 1);
  plan = advanced.plan;
  advanced = advanceAgentPlanState(plan, 2);
  plan = advanced.plan;
  advanced = advanceAgentPlanState(plan, 3);
  assert.equal(advanced.reason, "needs-confirmation");
  assert.equal(advanced.confirmStep, 3);

  const allowed = allowAgentPlanStep(plan, advanced.confirmStep);
  assert.equal(allowed.done, true);
  assert.deepEqual(allowed.plan.map((step) => step.st), ["done", "done", "done", "done"]);
});

test("agent mode view exposes tab-strip activity and postconditions", () => {
  const tabs = [
    { id: 1, url: "mercury.com/invoices" },
    { id: 2, url: "linear.app/team" },
  ];
  const view = buildAgentModeView({
    tabs,
    scope: ["mercury.com"],
    plan: buildAgentDryRunPlan(),
    running: true,
    confirmStep: 3,
    done: true,
  });
  assert.equal(view.chip, "running");
  assert.deepEqual(view.activeIds, [1]);
  assert.equal(view.wait, true);
  assert.equal(view.riskSteps, 1);
  assert.equal(view.postcondition, "Postconditions verified - 2 drafts in Notes - nothing sent");
});

test("agent mode commands avoid raw task text and expose bounded metadata", () => {
  const plan = buildAgentDryRunPlan();
  assert.deepEqual(buildAgentModeCommand("dryRun", { task: DEFAULT_AGENT_TASK, scope: ["mercury.com"], plan }), {
    commandType: "agent.mode.dry-run",
    payload: {
      action: "dryRun",
      task_length: DEFAULT_AGENT_TASK.length,
      scope_count: 1,
      step_count: 4,
      risk_steps: 1,
    },
  });
  assert.equal(buildAgentModeCommand("run", { scope: ["mercury.com"], plan }).commandType, "agent.mode.run");
  assert.equal(buildAgentModeCommand("allow", { confirmStep: 3, decision: "allowed" }).payload.decision, "allowed");
  assert.equal(stopAgentModeState().reason, "stopped");
});

test("large tab sets and plans stay bounded for agent visibility", () => {
  const tabs = Array.from({ length: 25000 }, (_, i) => ({ id: i, url: `site-${i % 500}.example/path/${i}` }));
  const plan = Array.from({ length: 1000 }, (_, i) => ({ id: `s-${i}`, n: `Step ${i}`, cap: i % 4 ? "read" : "compose", risk: i % 10 === 0 ? 1 : 0, st: "planned" }));
  const started = performance.now();
  const domains = agentScopeDomainsForTabs(tabs, 50);
  const view = buildAgentModeView({ tabs, scope: domains.slice(0, 10), plan, running: true });
  const duration = performance.now() - started;
  assert.equal(domains.length, 50);
  assert.ok(view.activeIds.length > 400);
  assert.equal(view.riskSteps, 100);
  assert.ok(duration < 45, `expected <=45ms, got ${duration.toFixed(3)}ms`);
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    item.fn();
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
    });
  } catch (error) {
    results.push({
      name: item.name,
      status: "failed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      error: error.stack || error.message || String(error),
    });
  }
}

const failed = results.filter((result) => result.status === "failed");
console.log(JSON.stringify({
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  duration_ms: Number((performance.now() - started).toFixed(3)),
  results,
}, null, 2));

if (failed.length > 0) process.exit(1);
