export const FOCUS_DURATION_OPTIONS = Object.freeze([15, 25, 45, 90]);
export const DEFAULT_FOCUS_BLOCKED_SITES = Object.freeze(["news.ycombinator.com", "x.com", "reddit.com", "youtube.com"]);

export function normalizeFocusMinutes(value, fallback = 25) {
  const numeric = Number.parseInt(value, 10);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(5, Math.min(180, numeric));
}

export function normalizeFocusGoal(goal) {
  return String(goal || "").trim().replace(/\s+/g, " ").slice(0, 160);
}

export function focusSecondsForMinutes(minutes) {
  return normalizeFocusMinutes(minutes) * 60;
}

export function formatFocusTime(seconds) {
  const safe = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function focusProgressPercent(leftSeconds, totalSeconds) {
  const total = Math.max(1, Math.round(Number(totalSeconds) || 1));
  const left = Math.max(0, Math.min(total, Math.round(Number(leftSeconds) || 0)));
  return Math.max(0, Math.min(100, Math.round((100 - (left / total) * 100) * 100) / 100));
}

export function createFocusSession({ minutes = 25, goal = "", blockedSites = DEFAULT_FOCUS_BLOCKED_SITES } = {}) {
  const normalizedMinutes = normalizeFocusMinutes(minutes);
  const totalSeconds = normalizedMinutes * 60;
  return {
    running: true,
    minutes: normalizedMinutes,
    goal: normalizeFocusGoal(goal),
    leftSeconds: totalSeconds,
    totalSeconds,
    blockedSites: [...blockedSites],
  };
}

export function tickFocusSession(session, elapsedSeconds = 1) {
  const totalSeconds = Math.max(1, Math.round(Number(session?.totalSeconds) || focusSecondsForMinutes(session?.minutes || 25)));
  const left = Math.max(0, Math.round(Number(session?.leftSeconds) || totalSeconds) - Math.max(1, Math.round(Number(elapsedSeconds) || 1)));
  const completed = left === 0;
  return {
    ...session,
    running: !completed,
    leftSeconds: completed ? totalSeconds : left,
    totalSeconds,
    completed,
  };
}

export function buildFocusView({ minutes = 25, running = false, leftSeconds = null, goal = "", blockedSites = DEFAULT_FOCUS_BLOCKED_SITES } = {}) {
  const normalizedMinutes = normalizeFocusMinutes(minutes);
  const totalSeconds = normalizedMinutes * 60;
  const left = leftSeconds == null ? totalSeconds : Math.max(0, Math.min(totalSeconds, Math.round(Number(leftSeconds) || 0)));
  return {
    minutes: normalizedMinutes,
    options: FOCUS_DURATION_OPTIONS,
    running: Boolean(running),
    goal: normalizeFocusGoal(goal),
    leftSeconds: left,
    totalSeconds,
    timeLabel: formatFocusTime(left),
    progressPercent: focusProgressPercent(left, totalSeconds),
    blockedSites: [...blockedSites],
    blockedCount: blockedSites.length,
  };
}

function normalizeDomain(input) {
  const raw = String(input?.url || input || "").trim().toLowerCase();
  if (!raw || raw.startsWith("nova://")) return null;
  try {
    const parsed = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? new URL(raw) : new URL(`https://${raw}`);
    return parsed.hostname;
  } catch {
    return raw.split(/[/?#]/, 1)[0] || null;
  }
}

export function isFocusBlockedSite(input, blockedSites = DEFAULT_FOCUS_BLOCKED_SITES) {
  const domain = normalizeDomain(input);
  if (!domain) return false;
  const index = blockedSites instanceof Set ? blockedSites : new Set(blockedSites);
  let cursor = domain;
  while (cursor) {
    if (index.has(cursor)) return true;
    const dot = cursor.indexOf(".");
    if (dot < 0) return false;
    cursor = cursor.slice(dot + 1);
  }
  return false;
}

export function createFocusBlockIndex(blockedSites = DEFAULT_FOCUS_BLOCKED_SITES) {
  return new Set(blockedSites.map((site) => String(site || "").trim().toLowerCase()).filter(Boolean));
}

export function buildFocusCommand(action, state = {}) {
  const view = buildFocusView(state);
  const normalizedAction = action === "complete" ? "complete" : action === "stop" ? "stop" : "start";
  return {
    commandType: `focus.${normalizedAction}`,
    payload: {
      action: normalizedAction,
      minutes: view.minutes,
      goal: view.goal || null,
      left_seconds: view.leftSeconds,
      total_seconds: view.totalSeconds,
      blocked_count: view.blockedCount,
    },
  };
}
