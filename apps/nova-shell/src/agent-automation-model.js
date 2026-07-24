export const DEFAULT_AGENT_SCHEDULES = Object.freeze([
  Object.freeze({ id: 1, name: "Morning triage", when: "Weekdays - 8:00", task: "Summarise new Linear issues assigned to me", on: true, last: "today 8:00", runs: 34 }),
  Object.freeze({ id: 2, name: "Deploy watch", when: "Every 30 min", task: "Check Vercel for failed builds, notify on failure", on: true, last: "22 min ago", runs: 612 }),
  Object.freeze({ id: 3, name: "Friday digest", when: "Fridays - 16:30", task: "Write a week-in-review from my open tabs and notes", on: false, last: "3 weeks ago", runs: 9 }),
]);

export const DEFAULT_AGENT_WATCHES = Object.freeze([
  Object.freeze({ id: 1, url: "vercel.com/nova/deployments", label: "Deploys", every: "5 min", last: "3 min ago", changed: true }),
  Object.freeze({ id: 2, url: "linear.app/nova/team", label: "Team board", every: "30 min", last: "12 min ago", changed: false }),
  Object.freeze({ id: 3, url: "intranet.wades.local/oncall", label: "On-call rota", every: "1 hour", last: "41 min ago", changed: false }),
]);

export const DEFAULT_AGENT_CONNECTIONS = Object.freeze([
  Object.freeze({ id: 1, name: "Linear", scopes: Object.freeze(["read issues", "comment"]), on: true, last: "8 min ago" }),
  Object.freeze({ id: 2, name: "GitHub", scopes: Object.freeze(["read repos", "open PRs"]), on: true, last: "1 hour ago" }),
  Object.freeze({ id: 3, name: "Vercel", scopes: Object.freeze(["read deployments"]), on: true, last: "3 min ago" }),
  Object.freeze({ id: 4, name: "Mercury", scopes: Object.freeze(["read balance"]), on: false, last: "never" }),
  Object.freeze({ id: 5, name: "Local filesystem", scopes: Object.freeze(["read ~/projects"]), on: false, last: "never" }),
]);

function sameId(left, right) {
  return String(left) === String(right);
}

function safeText(value, fallback = "") {
  const text = String(value ?? "").trim();
  return text || fallback;
}

export function buildAgentAutomationView({ schedules = [], watches = [], connections = [] } = {}) {
  const enabledSchedules = schedules.filter((item) => item.on).length;
  const changedWatches = watches.filter((item) => item.changed).length;
  const connectedTools = connections.filter((item) => item.on).length;
  return {
    schedules,
    watches,
    connections,
    summary: {
      schedules: schedules.length,
      enabledSchedules,
      pausedSchedules: schedules.length - enabledSchedules,
      watches: watches.length,
      changedWatches,
      connections: connections.length,
      connectedTools,
      disconnectedTools: connections.length - connectedTools,
    },
  };
}

export function toggleAgentScheduleState(schedules = [], id) {
  let changed = false;
  const next = schedules.map((item) => {
    if (!sameId(item.id, id)) return item;
    changed = true;
    return { ...item, on: !item.on };
  });
  return { schedules: changed ? next : schedules, changed };
}

export function createAgentScheduleState(schedules = [], input = {}) {
  const id = input.id ?? Date.now();
  const schedule = {
    id,
    name: safeText(input.name, "New schedule"),
    when: safeText(input.when, "Daily - 9:00"),
    task: safeText(input.task, "Describe what the agent should do"),
    on: Boolean(input.on),
    last: safeText(input.last, "never"),
    runs: Math.max(0, Number.isFinite(Number(input.runs)) ? Number(input.runs) : 0),
  };
  return { schedules: [...schedules, schedule], schedule };
}

export function runAgentScheduleState({ schedules = [], approvals = [], log = [], schedule = {}, nowId = Date.now() } = {}) {
  const name = safeText(schedule.name, "Schedule");
  const task = safeText(schedule.task, "run the scheduled task");
  const logEntry = {
    id: nowId,
    t: "just now",
    agent: name,
    verb: "Dry ran",
    target: task.toLowerCase(),
    site: "turing://agent",
    status: "dryrun",
    diff: [],
    detail: "Ran without touching anything so you can see what it would do. Approve it to let it act.",
  };
  const approval = {
    id: nowId + 1,
    agent: name,
    verb: "Apply",
    target: "the result of " + name.toLowerCase(),
    site: "turing://agent",
    cap: "post",
    detail: task + " - the dry run finished cleanly.",
    diff: [["Pending changes", "0", "1"]],
  };
  const nextSchedules = schedules.map((item) => sameId(item.id, schedule.id)
    ? { ...item, runs: Math.max(0, Number(item.runs) || 0) + 1, last: "just now" }
    : item);
  return {
    schedules: nextSchedules,
    log: [logEntry, ...log],
    approvals: approvals.some((item) => item.agent === name) ? approvals : [approval, ...approvals],
    logEntry,
    approval,
    command: buildAgentScheduleRunCommand(schedule),
  };
}

export function removeAgentWatchState(watches = [], id) {
  const next = watches.filter((item) => !sameId(item.id, id));
  return { watches: next, changed: next.length !== watches.length };
}

export function toggleAgentConnectionState(connections = [], id) {
  let changed = false;
  const next = connections.map((item) => {
    if (!sameId(item.id, id)) return item;
    changed = true;
    return { ...item, on: !item.on, last: item.on ? item.last : "just now" };
  });
  return { connections: changed ? next : connections, changed };
}

export function buildAgentScheduleToggleCommand(schedule = {}, nextOn = !schedule.on) {
  return {
    commandType: "agent.schedule.toggle",
    payload: {
      id: schedule.id ?? null,
      name: safeText(schedule.name),
      enabled: Boolean(nextOn),
    },
  };
}

export function buildAgentScheduleCreateCommand(schedule = {}) {
  return {
    commandType: "agent.schedule.create",
    payload: {
      id: schedule.id ?? null,
      name: safeText(schedule.name),
      when: safeText(schedule.when),
      enabled: Boolean(schedule.on),
    },
  };
}

export function buildAgentScheduleRunCommand(schedule = {}) {
  return {
    commandType: "agent.schedule.run",
    payload: {
      id: schedule.id ?? null,
      name: safeText(schedule.name),
      dry_run: true,
    },
  };
}

export function buildAgentWatchRemoveCommand(watch = {}) {
  return {
    commandType: "agent.watch.remove",
    payload: {
      id: watch.id ?? null,
      url: safeText(watch.url),
      label: safeText(watch.label),
    },
  };
}

export function buildAgentConnectionToggleCommand(connection = {}, nextOn = !connection.on) {
  return {
    commandType: "agent.connection.toggle",
    payload: {
      id: connection.id ?? null,
      name: safeText(connection.name),
      enabled: Boolean(nextOn),
      scopes: Array.isArray(connection.scopes) ? connection.scopes.map((scope) => safeText(scope)).filter(Boolean) : [],
    },
  };
}
