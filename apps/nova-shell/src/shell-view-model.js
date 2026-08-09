export const DEFAULT_SHELL_VIEW = "newtab";
export const DEFAULT_SETTINGS_SECTION = "privacy";
export const DEFAULT_AGENT_SECTION = "activity";

export const SHELL_VIEWS = Object.freeze([
  "newtab",
  "settings",
  "history",
  "agents",
  "agent",
  "canvas",
  "timemachine",
  "resources",
  "migrate",
  "extensions",
  "downloads",
]);

export const SETTINGS_SECTIONS = Object.freeze([
  "general",
  "privacy",
  "shields",
  "cookies",
  "passwords",
  "workspace",
  "performance",
  "appearance",
  "developer",
  "a11y",
  "migrate",
  "downloads",
]);

export const AGENT_SECTIONS = Object.freeze([
  "activity",
  "rules",
  "schedules",
  "watches",
  "connections",
]);

const VIEW_SET = new Set(SHELL_VIEWS);
const SETTINGS_SECTION_SET = new Set(SETTINGS_SECTIONS);
const AGENT_SECTION_SET = new Set(AGENT_SECTIONS);

function cleanToken(value, fallback) {
  const token = String(value || "").trim().toLowerCase();
  return token || fallback;
}

export function normalizeShellView(view = DEFAULT_SHELL_VIEW) {
  const token = cleanToken(view, DEFAULT_SHELL_VIEW);
  return VIEW_SET.has(token) ? token : DEFAULT_SHELL_VIEW;
}

export function normalizeSettingsSection(section = DEFAULT_SETTINGS_SECTION) {
  const token = cleanToken(section, DEFAULT_SETTINGS_SECTION);
  return SETTINGS_SECTION_SET.has(token) ? token : DEFAULT_SETTINGS_SECTION;
}

export function normalizeAgentSection(section = DEFAULT_AGENT_SECTION) {
  const token = cleanToken(section, DEFAULT_AGENT_SECTION);
  return AGENT_SECTION_SET.has(token) ? token : DEFAULT_AGENT_SECTION;
}

export function parseShellViewDestination(destination = "") {
  const dest = String(destination || "").trim();
  if (dest.startsWith("settings:")) {
    return {
      kind: "shell-view",
      view: "settings",
      section: normalizeSettingsSection(dest.slice("settings:".length)),
    };
  }
  if (dest.startsWith("agents:")) {
    return {
      kind: "shell-view",
      view: "agents",
      section: normalizeAgentSection(dest.slice("agents:".length)),
    };
  }
  if (VIEW_SET.has(dest)) {
    return {
      kind: "shell-view",
      view: dest,
      section: null,
    };
  }
  return {
    kind: "external-command",
    destination: dest,
  };
}

export function applyShellViewState(state = {}, view, section = null) {
  const normalizedView = normalizeShellView(view);
  const previous = {
    view: normalizeShellView(state.view),
    settingsSection: normalizeSettingsSection(state.settingsSection),
    agentSection: normalizeAgentSection(state.agentSection),
  };
  const next = {
    ...previous,
    view: normalizedView,
    pop: null,
    commandOpen: false,
    command: {
      type: "shell.view.open",
      payload: {
        view: normalizedView,
        section: section || null,
      },
    },
  };
  if (section && normalizedView === "agents") next.agentSection = normalizeAgentSection(section);
  if (section && normalizedView === "settings") next.settingsSection = normalizeSettingsSection(section);
  next.changed = next.view !== previous.view
    || next.settingsSection !== previous.settingsSection
    || next.agentSection !== previous.agentSection;
  return next;
}

export function commandPaletteShellDestination(destination = "") {
  const parsed = parseShellViewDestination(destination);
  if (parsed.kind !== "shell-view") return parsed;
  return {
    ...parsed,
    closePalette: true,
  };
}
