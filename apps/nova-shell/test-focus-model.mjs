import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildFocusCommand,
  buildFocusView,
  createFocusBlockIndex,
  createFocusSession,
  focusProgressPercent,
  formatFocusTime,
  isFocusBlockedSite,
  normalizeFocusGoal,
  normalizeFocusMinutes,
  tickFocusSession,
} from "./src/focus-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms: Number(ms.toFixed(3)) };
}

test("focus minutes, goals, time labels, and progress normalize deterministically", () => {
  assert.equal(normalizeFocusMinutes(1), 5);
  assert.equal(normalizeFocusMinutes(999), 180);
  assert.equal(normalizeFocusGoal("  Ship   browser core  "), "Ship browser core");
  assert.equal(formatFocusTime(61), "01:01");
  assert.equal(formatFocusTime(-1), "00:00");
  assert.equal(focusProgressPercent(300, 600), 50);
  assert.equal(focusProgressPercent(0, 600), 100);
});

test("focus sessions tick down and reset left time on completion", () => {
  const session = createFocusSession({ minutes: 5, goal: "Deep work" });
  assert.equal(session.leftSeconds, 300);
  const almost = tickFocusSession({ ...session, leftSeconds: 2 }, 1);
  assert.equal(almost.running, true);
  assert.equal(almost.leftSeconds, 1);
  const done = tickFocusSession(almost, 1);
  assert.equal(done.running, false);
  assert.equal(done.completed, true);
  assert.equal(done.leftSeconds, 300);
});

test("focus view exposes options, labels, progress, and blocked count", () => {
  const view = buildFocusView({ minutes: 25, running: true, leftSeconds: 750, goal: "Draft", blockedSites: ["x.com", "reddit.com"] });
  assert.equal(view.timeLabel, "12:30");
  assert.equal(view.progressPercent, 50);
  assert.deepEqual(view.options, [15, 25, 45, 90]);
  assert.equal(view.blockedCount, 2);
});

test("blocked-site matching handles subdomains, full URLs, and internal pages", () => {
  assert.equal(isFocusBlockedSite("https://old.reddit.com/r/rust"), true);
  assert.equal(isFocusBlockedSite({ url: "news.ycombinator.com/item?id=1" }), true);
  assert.equal(isFocusBlockedSite("notreddit.com"), false);
  assert.equal(isFocusBlockedSite("nova://newtab"), false);
});

test("focus commands emit bounded typed host payloads", () => {
  const command = buildFocusCommand("start", {
    minutes: 25,
    running: true,
    leftSeconds: 1500,
    goal: "Write tests",
    blockedSites: ["x.com", "reddit.com"],
  });
  assert.equal(command.commandType, "focus.start");
  assert.deepEqual(command.payload, {
    action: "start",
    minutes: 25,
    goal: "Write tests",
    left_seconds: 1500,
    total_seconds: 1500,
    blocked_count: 2,
  });
  assert.equal(JSON.stringify(command.payload).length < 256, true);
  assert.equal(buildFocusCommand("complete", command.payload).commandType, "focus.complete");
});

test("large blocked lists stay bounded for focus-mode site checks", () => {
  const blocked = Array.from({ length: 10000 }, (_, index) => `site-${index}.example.com`);
  const blockIndex = createFocusBlockIndex(blocked);
  const { value, ms } = measure("isFocusBlockedSite(10000 blocked sites)", () => {
    let hits = 0;
    for (let item = 0; item < 1000; item += 1) {
      if (isFocusBlockedSite(`https://login.site-${item * 7}.example.com/path`, blockIndex)) hits += 1;
    }
    return hits;
  }, 80);
  assert.equal(value, 1000);
  return { ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const extra = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...extra,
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

if (failed.length) process.exit(1);
