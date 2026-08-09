const ENGINE_CONSOLE_PREFIX = "TURING_ENGINE_COMMAND";
const MAX_ENGINE_PAYLOAD_BYTES = 64 * 1024;
// Two kinds of record travel this bridge, and conflating them is what let a
// keystroke ride the same channel that spawns processes and reparents windows.
//
//   observation — "the user did something". Never causes a privileged effect.
//                 Its payload is projected below, so it cannot carry typed text
//                 even if a caller passes some.
//   control     — "make the host do something". Narrow, and the host acts only
//                 on these (see EngineCommandChannel in main.rs).
//
// A new command type is control by default: forgetting to classify one must
// fail towards "the host ignores it", never towards "the host runs it".
export const ENGINE_OBSERVATION_COMMANDS = new Set([
  "ui.control.click",
  "ui.control.pointerdown",
  "ui.control.input",
  "ui.control.change",
  "ui.keyboard",
]);

export function engineCommandChannel(type) {
  return ENGINE_OBSERVATION_COMMANDS.has(String(type || "")) ? "observation" : "control";
}

// Observation payloads are rebuilt field by field rather than passed through.
// This is the enforcement point for "no user content leaves the page": it holds
// even if a future caller starts attaching the value, the URL, or the element's
// text to one of these records.
function projectObservationPayload(type, payload = {}) {
  const bool = (value) => Boolean(value);
  const count = (value) => (Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : 0);
  const token = (value, max = 64) => String(value ?? "").slice(0, max);
  if (type === "ui.keyboard") {
    return {
      // Named keys only (Enter, Escape, ArrowDown). A single printable
      // character is content and is dropped upstream; this keeps it dropped.
      key: typeof payload.key === "string" && [...payload.key].length > 1 ? token(payload.key, 24) : null,
      code: token(payload.code, 32),
      ctrl: bool(payload.ctrl),
      meta: bool(payload.meta),
      shift: bool(payload.shift),
      alt: bool(payload.alt),
    };
  }
  return {
    tag: token(payload.tag, 16),
    className: token(payload.className, 120),
    label: token(payload.label, 120),
    name: token(payload.name, 64),
    valueLength: count(payload.valueLength),
  };
}

const SUPPORTED_ENGINE_COMMANDS = new Set([
  "agent.approval.decide",
  "agent.connection.toggle",
  "agent.mode.confirm",
  "agent.mode.deny",
  "agent.mode.dry-run",
  "agent.mode.mark",
  "agent.mode.run",
  "agent.mode.scope.toggle",
  "agent.mode.stop",
  "agent.permission.set",
  "agent.schedule.create",
  "agent.schedule.run",
  "agent.schedule.toggle",
  "agent.watch.remove",
  "browser.load.fail",
  "browser.load.finish",
  "browser.load.resume",
  "browser.load.start",
  "browser.load.suspend",
  "browser.load.batch-start",
  "browser.surface.attach",
  "browser.surface.detach",
  "capture.annotate",
  "capture.copy",
  "capture.save",
  "data.reload",
  "devtools.close",
  "devtools.console.evaluate",
  "devtools.diagnostic.export",
  "devtools.mark",
  "devtools.network.select",
  "devtools.record",
  "devtools.replay",
  "devtools.resize",
  "devtools.tab.select",
  "extension.install",
  "extension.remove",
  "extension.store.open",
  "extension.toggle",
  "focus.complete",
  "focus.start",
  "focus.stop",
  "library.bookmark.toggle",
  "library.download.clear",
  "library.download.cancel",
  "library.download.retry",
  "library.download.resume",
  "library.download.pause",
  "library.download.remove",
  "library.download.show",
  "library.download.start",
  "library.reading.open",
  "library.reading.save",
  "library.workspace.export",
  "navigation.copy-curl",
  "navigation.hard-reload",
  "navigation.history",
  "navigation.navigate",
  "navigation.reload",
  "navigation.copy-url",
  "site.clear-data",
  "observability.mark",
  "resources.freeze-idle",
  "resources.freeze.toggle",
  "resources.mark",
  "resources.owner.select",
  "shell.view.open",
  "shell.sidebar.toggle",
  "tabs.close.request",
  "tabs.duplicate",
  "tabs.reopen-closed",
  "tabs.bulk-create",
  "tabs.create",
  "tabs.private.create",
  "tabs.activate",
  "window.close",
  "window.minimize",
  "window.toggle-maximize",
  "view.reader.toggle",
  "view.split.toggle",
  "settings.toggle",
  "tests.run",
  "tests.run-all",
  "tests.run-category",
  "ui.control.click",
  "ui.control.pointerdown",
  "ui.control.input",
  "ui.control.change",
  "ui.keyboard",
]);

function isBridgeEnabled() {
  try {
    return new URL(window.location.href).searchParams.get("turing_engine_bridge") === "1";
  } catch {
    return false;
  }
}

// A prefix test is not a host check: "http://127.0.0.1:9999@evil.example/"
// starts with the expected text but resolves to evil.example, which would send
// the whole command stream off-machine. Parse and check the parts.
export function loopbackEngineEndpoint(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "http:") return null;
    if (url.hostname !== "127.0.0.1") return null;
    if (url.username || url.password) return null;
    if (!url.port) return null;
    if (url.pathname !== "/engine-command") return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function engineHttpEndpoint() {
  try {
    return loopbackEngineEndpoint(new URL(window.location.href).searchParams.get("turing_engine_http"));
  } catch {
    return null;
  }
}

function engineHttpToken() {
  try {
    return new URL(window.location.href).searchParams.get("turing_engine_token") || "";
  } catch {
    return "";
  }
}

function sendHostRecord(endpoint, record, token) {
  if (!endpoint) return;
  try {
    if (typeof fetch === "function") {
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
        headers: token ? { "x-turing-engine-token": token } : undefined,
        body: record,
      }).catch(() => {});
    }
  } catch {
    // Console logging remains as a diagnostic fallback.
  }
  try {
    if (typeof Image !== "function") return;
    const encoded = encodeURIComponent(record);
    if (encoded.length > 60000) return;
    const beacons = window.__TURING_ENGINE_BEACONS__ || (window.__TURING_ENGINE_BEACONS__ = []);
    const image = new Image();
    const dispose = () => {
      const index = beacons.indexOf(image);
      if (index >= 0) beacons.splice(index, 1);
    };
    image.onload = dispose;
    image.onerror = dispose;
    image.referrerPolicy = "no-referrer";
    beacons.push(image);
    // An Image load cannot set headers, so this path carries the token in the
    // query string instead.
    const auth = token ? `token=${encodeURIComponent(token)}&` : "";
    image.src = `${endpoint}?${auth}record=${encoded}&t=${Date.now().toString(36)}${beacons.length.toString(36)}`;
  } catch {
    // Console logging remains as a diagnostic fallback.
  }
}

export function installEngineBridge() {
  const commandHistory = [];
  const engineState = {
    version: 1,
    lastCommand: null,
    rejectedCommands: 0,
  };
  const bridgeEnabled = isBridgeEnabled();
  const hostHttpEndpoint = engineHttpEndpoint();
  const hostHttpToken = engineHttpToken();

  // This is the browser-facing adapter boundary. The prototype keeps the
  // engine side in-process, but all source interactions cross this typed object
  // so a Rust/Servo host can replace it without changing Nova components.
  window.__TURING_ENGINE__ = {
    version: 1,
    dispatch(command) {
      if (!command || command.version !== 1 || typeof command.type !== "string"
        || !SUPPORTED_ENGINE_COMMANDS.has(command.type)) {
        engineState.rejectedCommands += 1;
        return false;
      }
      const channel = engineCommandChannel(command.type);
      // Observation records are rebuilt from a fixed shape before they are
      // serialized, so nothing the user typed can ride this channel.
      const payload = channel === "observation"
        ? projectObservationPayload(command.type, command.payload ?? {})
        : command.payload ?? {};
      let serializedPayload;
      try {
        serializedPayload = JSON.stringify(payload);
      } catch {
        engineState.rejectedCommands += 1;
        return false;
      }
      if (serializedPayload === undefined
        || new TextEncoder().encode(serializedPayload).byteLength > MAX_ENGINE_PAYLOAD_BYTES) {
        engineState.rejectedCommands += 1;
        return false;
      }
      const payloadBytes = new TextEncoder().encode(serializedPayload).byteLength;
      // Retain the projected form, not the caller's object: lastCommand is
      // reachable from snapshot(), so keeping the raw payload would hand a page
      // script exactly what the projection just removed.
      const recorded = { ...command, payload, channel };
      engineState.lastCommand = recorded;
      commandHistory.push(recorded);
      if (commandHistory.length > 128) commandHistory.shift();
      document.documentElement.dataset.turingLastCommand = command.type;
      window.__TURING_OBSERVABILITY__?.recordCommand?.(command, { payloadBytes });
      const hostRecord = [ENGINE_CONSOLE_PREFIX, command.version, command.type, serializedPayload].join("\t");
      // NOTE: the record carries the serialized payload, because the host needs
      // it (a surface attach is only actionable with its href and rect). That
      // is exactly why payloads must not contain typed text — see the keyboard
      // listener below and describeControl in the design source.
      sendHostRecord(hostHttpEndpoint, hostRecord, hostHttpToken);
      if (bridgeEnabled && typeof console !== "undefined" && typeof console.log === "function") {
        console.log(hostRecord);
      }
      return true;
    },
    snapshot() {
      return {
        ...engineState,
        supportedTypes: [...SUPPORTED_ENGINE_COMMANDS],
        // Project away payloads: any script in the document can read this, and
        // the raw history would hand it the recent command stream verbatim.
        commands: commandHistory.map((entry) => ({
          type: entry.type,
          version: entry.version,
          atMs: entry.atMs,
        })),
      };
    },
  };

  window.addEventListener("keydown", (event) => {
    // Never report the typed character. This listener sees every keystroke in
    // the shell — including the address bar, the command palette and the
    // credential fields — and the record it produces is written to stdout and
    // sent to the host endpoint, so reporting `key` made the shell a keylogger.
    // `code` is the physical key position, which is what shortcut observability
    // actually needs; named keys (Enter, Escape, ArrowDown) stay readable
    // because they carry no content.
    const target = event.target;
    const editable = Boolean(target)
      && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/i.test(target.tagName || ""));
    const printable = typeof event.key === "string" && [...event.key].length === 1;
    window.__TURING_ENGINE__.dispatch({
      version: 1,
      type: "ui.keyboard",
      payload: {
        key: editable || printable ? null : event.key,
        code: event.code,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        shift: event.shiftKey,
        alt: event.altKey,
      },
    });
  });

  return { bridgeEnabled, hostHttpEndpoint };
}
