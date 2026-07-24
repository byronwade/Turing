const ENGINE_CONSOLE_PREFIX = "TURING_ENGINE_COMMAND";
const MAX_ENGINE_PAYLOAD_BYTES = 64 * 1024;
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

function engineHttpEndpoint() {
  try {
    const endpoint = new URL(window.location.href).searchParams.get("turing_engine_http");
    return endpoint && endpoint.startsWith("http://127.0.0.1:") ? endpoint : null;
  } catch {
    return null;
  }
}

function sendHostRecord(endpoint, record) {
  if (!endpoint) return;
  try {
    if (typeof fetch === "function") {
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        keepalive: true,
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
    image.src = `${endpoint}?record=${encoded}&t=${Date.now().toString(36)}${beacons.length.toString(36)}`;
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
      let serializedPayload;
      try {
        serializedPayload = JSON.stringify(command.payload ?? {});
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
      engineState.lastCommand = command;
      commandHistory.push(command);
      if (commandHistory.length > 128) commandHistory.shift();
      document.documentElement.dataset.turingLastCommand = command.type;
      window.__TURING_OBSERVABILITY__?.recordCommand?.(command, { payloadBytes });
      const hostRecord = [ENGINE_CONSOLE_PREFIX, command.version, command.type, serializedPayload].join("\t");
      sendHostRecord(hostHttpEndpoint, hostRecord);
      if (bridgeEnabled && typeof console !== "undefined" && typeof console.log === "function") {
        // The native host observes the type and payload size only. Raw payloads
        // stay inside the page adapter so typed input is not written to stdout.
        console.log(hostRecord);
      }
      return true;
    },
    snapshot() {
      return {
        ...engineState,
        supportedTypes: [...SUPPORTED_ENGINE_COMMANDS],
        commands: commandHistory.slice(),
      };
    },
  };

  window.addEventListener("keydown", (event) => {
    window.__TURING_ENGINE__.dispatch({
      version: 1,
      type: "ui.keyboard",
      payload: {
        key: event.key,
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
