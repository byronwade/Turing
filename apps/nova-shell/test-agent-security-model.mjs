import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  AGENT_CAPABILITY_DEFS,
  AGENT_CAPABILITY_LEVELS,
  agentCapabilityDefault,
  agentCapabilityLevel,
  buildAgentPermissionCommand,
  buildAgentPermissionsView,
  buildApprovalDecisionCommand,
  decideAgentApprovalState,
  normalizeAgentCapabilityLevel,
  normalizeApprovalDecision,
  setAgentCapabilityState,
} from "./src/agent-security-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("capability definitions keep conservative defaults", () => {
  assert.deepEqual(AGENT_CAPABILITY_LEVELS, ["allow", "ask", "never"]);
  assert.equal(agentCapabilityDefault("read"), "allow");
  assert.equal(agentCapabilityDefault("nav"), "allow");
  assert.equal(agentCapabilityDefault("fill"), "ask");
  assert.equal(agentCapabilityDefault("spend"), "never");
  assert.equal(agentCapabilityDefault("unknown"), "ask");
  assert.equal(AGENT_CAPABILITY_DEFS.some((cap) => cap.id === "spend" && cap.consequence), true);
});

test("level normalization rejects unknown input", () => {
  assert.equal(normalizeAgentCapabilityLevel("ALLOW"), "allow");
  assert.equal(normalizeAgentCapabilityLevel("bad", "never"), "never");
  assert.equal(normalizeAgentCapabilityLevel(null), "ask");
  assert.equal(agentCapabilityLevel({ fill: "allow", spend: "bad" }, "fill"), "allow");
  assert.equal(agentCapabilityLevel({ fill: "allow", spend: "bad" }, "spend"), "never");
});

test("capability state stores only overrides from defaults", () => {
  const allowedFill = setAgentCapabilityState({}, "fill", "allow");
  assert.deepEqual(allowedFill, { fill: "allow" });
  const resetFill = setAgentCapabilityState(allowedFill, "fill", "ask");
  assert.deepEqual(resetFill, {});
  const allowRead = setAgentCapabilityState({}, "read", "allow");
  assert.deepEqual(allowRead, {});
  const neverRead = setAgentCapabilityState({}, "read", "never");
  assert.deepEqual(neverRead, { read: "never" });
  assert.deepEqual(setAgentCapabilityState({ fill: "allow" }, "unknown", "never"), { fill: "allow" });
});

test("permissions view summarizes free-to-act posture", () => {
  const safe = buildAgentPermissionsView({});
  assert.equal(safe.rows.length, AGENT_CAPABILITY_DEFS.length);
  assert.equal(safe.freeToAct, 0);
  assert.equal(safe.posture, "ask-before-action");
  assert.match(safe.headline, /must ask/);

  const permissive = buildAgentPermissionsView({ fill: "allow", post: "allow", spend: "allow" });
  assert.equal(permissive.freeToAct, 3);
  assert.equal(permissive.posture, "review-allowed-actions");
  assert.match(permissive.description, /will not stop/);
});

test("permission commands include previous and default levels", () => {
  assert.deepEqual(buildAgentPermissionCommand("unknown", "allow"), {
    commandType: "agent.permission.set",
    payload: { accepted: false, reason: "unknown-capability" },
  });
  assert.deepEqual(buildAgentPermissionCommand("fill", "never", { fill: "allow" }), {
    commandType: "agent.permission.set",
    payload: {
      accepted: true,
      capability: "fill",
      level: "never",
      previous_level: "allow",
      default_level: "ask",
    },
  });
});

test("approval decisions produce bounded state transitions and host payloads", () => {
  const approvals = [
    { id: 1, agent: "Deploy watch", verb: "Post", target: "PR comment", site: "github.com", cap: "post", diff: [["comments", "14", "15"]] },
    { id: 2, agent: "Morning triage", verb: "Fill", target: "standup", site: "intranet", cap: "fill", diff: [] },
  ];
  const approved = decideAgentApprovalState({
    approvals,
    log: [],
    approval: approvals[0],
    decision: "approve",
    nowId: 99,
  });
  assert.equal(approved.approvals.length, 1);
  assert.equal(approved.logEntry.status, "applied");
  assert.equal(approved.command.commandType, "agent.approval.decide");
  assert.deepEqual(approved.command.payload, {
    decision: "approved",
    id: 1,
    agent: "Deploy watch",
    capability: "post",
    site: "github.com",
  });

  const denied = decideAgentApprovalState({
    approvals,
    log: approved.log,
    approval: approvals[1],
    decision: false,
    nowId: 100,
  });
  assert.equal(denied.logEntry.status, "blocked");
  assert.deepEqual(denied.logEntry.diff, []);
  assert.equal(denied.log.length, 2);
});

test("approval command normalization is explicit", () => {
  assert.equal(normalizeApprovalDecision("approved"), "approved");
  assert.equal(normalizeApprovalDecision("approve"), "approved");
  assert.equal(normalizeApprovalDecision(true), "approved");
  assert.equal(normalizeApprovalDecision("deny"), "denied");
  assert.equal(normalizeApprovalDecision(false), "denied");
  assert.deepEqual(buildApprovalDecisionCommand({ id: 7, agent: "A", cap: "spend", site: "checkout" }, "deny"), {
    commandType: "agent.approval.decide",
    payload: {
      decision: "denied",
      id: 7,
      agent: "A",
      capability: "spend",
      site: "checkout",
    },
  });
});

test("large approval queues stay cheap", () => {
  const approvals = Array.from({ length: 10000 }, (_, index) => ({
    id: index,
    agent: "A",
    verb: "Post",
    target: `item-${index}`,
    site: "example.com",
    cap: "post",
    diff: [],
  }));
  const started = performance.now();
  const decided = decideAgentApprovalState({
    approvals,
    log: [],
    approval: approvals[5000],
    decision: "deny",
    nowId: 1,
  });
  const elapsed = performance.now() - started;
  assert.equal(decided.approvals.length, 9999);
  assert.equal(decided.log.length, 1);
  assert.ok(elapsed < 25, `large approval decision took ${elapsed.toFixed(3)}ms`);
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
