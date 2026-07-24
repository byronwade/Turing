import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  DEFAULT_AGENT_CONNECTIONS,
  DEFAULT_AGENT_SCHEDULES,
  DEFAULT_AGENT_WATCHES,
  buildAgentAutomationView,
  buildAgentConnectionToggleCommand,
  buildAgentScheduleCreateCommand,
  buildAgentScheduleRunCommand,
  buildAgentScheduleToggleCommand,
  buildAgentWatchRemoveCommand,
  createAgentScheduleState,
  removeAgentWatchState,
  runAgentScheduleState,
  toggleAgentConnectionState,
  toggleAgentScheduleState,
} from "./src/agent-automation-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

test("defaults expose schedules, watches, and connections", () => {
  assert.equal(DEFAULT_AGENT_SCHEDULES.length, 3);
  assert.equal(DEFAULT_AGENT_WATCHES.length, 3);
  assert.equal(DEFAULT_AGENT_CONNECTIONS.length, 5);
  const view = buildAgentAutomationView({
    schedules: DEFAULT_AGENT_SCHEDULES,
    watches: DEFAULT_AGENT_WATCHES,
    connections: DEFAULT_AGENT_CONNECTIONS,
  });
  assert.deepEqual(view.summary, {
    schedules: 3,
    enabledSchedules: 2,
    pausedSchedules: 1,
    watches: 3,
    changedWatches: 1,
    connections: 5,
    connectedTools: 3,
    disconnectedTools: 2,
  });
});

test("schedule toggles preserve unknown ids and emit payloads", () => {
  const before = DEFAULT_AGENT_SCHEDULES;
  const toggled = toggleAgentScheduleState(before, 1);
  assert.equal(toggled.changed, true);
  assert.equal(toggled.schedules[0].on, false);
  assert.equal(toggleAgentScheduleState(before, "missing").schedules, before);
  assert.deepEqual(buildAgentScheduleToggleCommand(before[0], false), {
    commandType: "agent.schedule.toggle",
    payload: { id: 1, name: "Morning triage", enabled: false },
  });
});

test("schedule creation normalizes sparse input", () => {
  const created = createAgentScheduleState([], { id: 99, name: "  ", when: "", task: "", runs: -4 });
  assert.deepEqual(created.schedule, {
    id: 99,
    name: "New schedule",
    when: "Daily - 9:00",
    task: "Describe what the agent should do",
    on: false,
    last: "never",
    runs: 0,
  });
  assert.deepEqual(buildAgentScheduleCreateCommand(created.schedule), {
    commandType: "agent.schedule.create",
    payload: { id: 99, name: "New schedule", when: "Daily - 9:00", enabled: false },
  });
});

test("schedule runs update logs, approvals, schedule counters, and command payloads", () => {
  const schedule = DEFAULT_AGENT_SCHEDULES[0];
  const result = runAgentScheduleState({
    schedules: DEFAULT_AGENT_SCHEDULES,
    approvals: [],
    log: [],
    schedule,
    nowId: 500,
  });
  assert.equal(result.schedules[0].runs, schedule.runs + 1);
  assert.equal(result.schedules[0].last, "just now");
  assert.equal(result.log[0].status, "dryrun");
  assert.equal(result.approvals[0].agent, "Morning triage");
  assert.deepEqual(result.command, buildAgentScheduleRunCommand(schedule));

  const deduped = runAgentScheduleState({
    schedules: DEFAULT_AGENT_SCHEDULES,
    approvals: result.approvals,
    log: result.log,
    schedule,
    nowId: 600,
  });
  assert.equal(deduped.approvals.length, 1);
  assert.equal(deduped.log.length, 2);
});

test("watch removal is explicit and command payload stays metadata-only", () => {
  const removed = removeAgentWatchState(DEFAULT_AGENT_WATCHES, 2);
  assert.equal(removed.changed, true);
  assert.equal(removed.watches.some((watch) => watch.id === 2), false);
  assert.equal(removeAgentWatchState(DEFAULT_AGENT_WATCHES, "missing").changed, false);
  assert.deepEqual(buildAgentWatchRemoveCommand(DEFAULT_AGENT_WATCHES[1]), {
    commandType: "agent.watch.remove",
    payload: { id: 2, url: "linear.app/nova/team", label: "Team board" },
  });
});

test("connection toggle preserves scopes and updates active summary", () => {
  const result = toggleAgentConnectionState(DEFAULT_AGENT_CONNECTIONS, 4);
  assert.equal(result.changed, true);
  assert.equal(result.connections[3].on, true);
  assert.equal(result.connections[3].last, "just now");
  assert.equal(buildAgentAutomationView({ connections: result.connections }).summary.connectedTools, 4);
  assert.deepEqual(buildAgentConnectionToggleCommand(DEFAULT_AGENT_CONNECTIONS[3], true), {
    commandType: "agent.connection.toggle",
    payload: { id: 4, name: "Mercury", enabled: true, scopes: ["read balance"] },
  });
});

test("large automation lists stay bounded for developer stress", () => {
  const schedules = Array.from({ length: 10000 }, (_, index) => ({
    id: index,
    name: `Schedule ${index}`,
    when: "Daily - 9:00",
    task: `Task ${index}`,
    on: index % 2 === 0,
    last: "never",
    runs: index,
  }));
  const watches = Array.from({ length: 10000 }, (_, index) => ({
    id: index,
    url: `example.com/${index}`,
    label: `Watch ${index}`,
    every: "5 min",
    last: "never",
    changed: index % 10 === 0,
  }));
  const connections = Array.from({ length: 10000 }, (_, index) => ({
    id: index,
    name: `Connection ${index}`,
    scopes: ["read"],
    on: index % 3 === 0,
    last: "never",
  }));
  const started = performance.now();
  const view = buildAgentAutomationView({ schedules, watches, connections });
  const toggled = toggleAgentScheduleState(schedules, 7777);
  const removed = removeAgentWatchState(watches, 7777);
  const connected = toggleAgentConnectionState(connections, 7777);
  const elapsed = performance.now() - started;
  assert.equal(view.summary.schedules, 10000);
  assert.equal(toggled.schedules[7777].on, true);
  assert.equal(removed.watches.length, 9999);
  assert.equal(connected.connections[7777].on, true);
  assert.ok(elapsed < 35, `large automation model pass took ${elapsed.toFixed(3)}ms`);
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
