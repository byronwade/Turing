export const SHELL_API_VERSION = 1;

function compactPayload(payload = {}) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined),
  );
}

export function createShellApi(windowLike = typeof window !== "undefined" ? window : null) {
  const dispatch = (type, payload = {}) => Boolean(
    windowLike?.__TURING_ENGINE__?.dispatch?.({
      version: 1,
      type,
      payload: compactPayload(payload),
    }),
  );
  const action = (name, ...args) => {
    const fn = windowLike?.__TURING_UI_ACTIONS__?.[name];
    return typeof fn === "function" ? fn(...args) : undefined;
  };
  const didAction = (name, ...args) => action(name, ...args) === true;

  const api = {
    version: SHELL_API_VERSION,
    dispatch,
    navigation: {
      navigate(query, extras = {}) {
        if (extras.stateful !== false && didAction("navigate", query, extras)) return true;
        return dispatch("navigation.navigate", { query, ...extras });
      },
      back(id) {
        if (didAction("back", id)) return true;
        return dispatch("navigation.history", { direction: -1, id });
      },
      forward(id) {
        if (didAction("forward", id)) return true;
        return dispatch("navigation.history", { direction: 1, id });
      },
      reload(id, url) {
        if (didAction("reload", id)) return true;
        return dispatch("navigation.reload", { id, url });
      },
      hardReload(id, url) {
        if (didAction("hardReload", id)) return true;
        return dispatch("navigation.hard-reload", { id, url, bypass_cache: true });
      },
      copyUrl(id, url) {
        return dispatch("navigation.copy-url", { id, url });
      },
      copyCurl(id, url, command) {
        return dispatch("navigation.copy-curl", { id, url, command });
      },
    },
    tabs: {
      create(id, url, detail = {}) {
        if (detail.background && url && url !== "nova://newtab" && didAction("openBackgroundTab", url, { id, ...detail })) return true;
        if (url && url !== "nova://newtab" && didAction("openTab", url, { id })) return true;
        if ((!url || url === "nova://newtab") && didAction("newTab", { id })) return true;
        return dispatch("tabs.create", { id, url, ...detail });
      },
      bulkCreate(urls = [], detail = {}) {
        const targets = Array.isArray(urls) ? urls : [];
        const options = {
          count: detail.count || targets.length,
          background: detail.background !== false,
          replaceExisting: detail.replaceExisting !== false,
          individualCommands: false,
          source: detail.source || "shell-api",
          ...detail,
        };
        const actionResult = action("openTabsBulk", targets, options) || action("stressOpenRealTabs", targets, options);
        if (actionResult) return actionResult;
        return dispatch("tabs.bulk-create", {
          urls: targets,
          count: targets.length,
          ...options,
        });
      },
      createPrivate(id, url) {
        return dispatch("tabs.private.create", { id, url, private: true });
      },
      activate(id, url) {
        return dispatch("tabs.activate", { id, url });
      },
      close(id, url) {
        if (didAction("closeTab", id)) return true;
        return dispatch("tabs.close.request", { id, url });
      },
      duplicate(id) {
        if (didAction("duplicateTab", id)) return true;
        return dispatch("tabs.duplicate", { id });
      },
      reopenClosed(index) {
        if (didAction("reopenClosed", index)) return true;
        return dispatch("tabs.reopen-closed", { index });
      },
    },
    browser: {
      loadStart(id, detail = {}) {
        return dispatch("browser.load.start", { id, ...detail });
      },
      loadFinish(id, detail = {}) {
        return dispatch("browser.load.finish", { id, status: "complete", ...detail });
      },
      loadFail(id, detail = {}) {
        return dispatch("browser.load.fail", { id, status: "error", ...detail });
      },
      suspend(id, detail = {}) {
        return dispatch("browser.load.suspend", { id, lifecycle: "suspended", ...detail });
      },
      resume(id, detail = {}) {
        return dispatch("browser.load.resume", { id, lifecycle: "attached", ...detail });
      },
      attachSurface(id, detail = {}) {
        return dispatch("browser.surface.attach", { id, lifecycle: "attached", ...detail });
      },
      detachSurface(id, detail = {}) {
        return dispatch("browser.surface.detach", { id, lifecycle: "detached", ...detail });
      },
    },
    view: {
      open(name, extras = {}) {
        return dispatch("shell.view.open", { name, ...extras });
      },
      toggleSidebar(side = "left") {
        return dispatch("shell.sidebar.toggle", { side });
      },
      toggleReader(id) {
        return dispatch("view.reader.toggle", { id });
      },
      toggleSplit(id) {
        return dispatch("view.split.toggle", { id });
      },
    },
    settings: {
      toggle(key, value) {
        return dispatch("settings.toggle", { key, value });
      },
    },
    agent: {
      setPermission(capability, level, detail = {}) {
        return dispatch("agent.permission.set", { capability, level, ...detail });
      },
      decideApproval(id, decision, detail = {}) {
        return dispatch("agent.approval.decide", { id, decision, ...detail });
      },
      createSchedule(schedule = {}) {
        return dispatch("agent.schedule.create", schedule);
      },
      toggleSchedule(id, enabled, detail = {}) {
        return dispatch("agent.schedule.toggle", { id, enabled, ...detail });
      },
      runSchedule(id, detail = {}) {
        return dispatch("agent.schedule.run", { id, dry_run: true, ...detail });
      },
      removeWatch(id, detail = {}) {
        return dispatch("agent.watch.remove", { id, ...detail });
      },
      toggleConnection(id, enabled, detail = {}) {
        return dispatch("agent.connection.toggle", { id, enabled, ...detail });
      },
      mode: {
        dryRun(detail = {}) {
          return dispatch("agent.mode.dry-run", { action: "dryRun", ...detail });
        },
        run(detail = {}) {
          return dispatch("agent.mode.run", { action: "run", ...detail });
        },
        stop(detail = {}) {
          return dispatch("agent.mode.stop", { action: "stop", ...detail });
        },
        toggleScope(origin, detail = {}) {
          return dispatch("agent.mode.scope.toggle", { action: "scopeToggle", origin, ...detail });
        },
        confirm(confirmStep, detail = {}) {
          return dispatch("agent.mode.confirm", { action: "allow", confirm_step: confirmStep, ...detail });
        },
        deny(confirmStep, detail = {}) {
          return dispatch("agent.mode.deny", { action: "deny", confirm_step: confirmStep, ...detail });
        },
      },
    },
    extensions: {
      toggle(id, enabled, detail = {}) {
        return dispatch("extension.toggle", { id, enabled, ...detail });
      },
      install(extension = {}) {
        return dispatch("extension.install", extension);
      },
      remove(id, detail = {}) {
        return dispatch("extension.remove", { id, ...detail });
      },
      openStore(query = "") {
        return dispatch("extension.store.open", { query });
      },
    },
    site: {
      clearData(domain, detail = {}) {
        return dispatch("site.clear-data", { domain, ...detail });
      },
    },
    data: {
      async refresh(detail = {}) {
        dispatch("data.reload", {
          reason: detail.reason || "manual",
          source: detail.source || "shell-api",
        });
        const refresh = windowLike?.__TURING_LIVE_DATA__?.refresh;
        if (typeof refresh !== "function") {
          return {
            ok: false,
            changed: false,
            status: "unavailable",
            updated: null,
            durationMs: null,
            error: "live-data-unavailable",
          };
        }
        return refresh();
      },
      snapshot() {
        return windowLike?.__TURING_LIVE_DATA__?.snapshot?.() || null;
      },
    },
    library: {
      reading: {
        save(tab = {}) {
          return dispatch("library.reading.save", {
            id: tab.id,
            url: tab.url,
            title: tab.title || tab.label,
          });
        },
        open() {
          return dispatch("library.reading.open");
        },
      },
      bookmarks: {
        toggle(tab = {}) {
          return dispatch("library.bookmark.toggle", {
            id: tab.id,
            url: tab.url,
            title: tab.title || tab.label,
          });
        },
      },
      downloads: {
        start(download = {}) {
          return dispatch("library.download.start", download);
        },
        remove(name) {
          return dispatch("library.download.remove", { name });
        },
        pause(name) {
          return dispatch("library.download.pause", { name });
        },
        resume(name) {
          return dispatch("library.download.resume", { name });
        },
        cancel(name) {
          return dispatch("library.download.cancel", { name });
        },
        retry(name) {
          return dispatch("library.download.retry", { name });
        },
        show(name) {
          return dispatch("library.download.show", { name });
        },
        clear() {
          return dispatch("library.download.clear");
        },
      },
      workspace: {
        export(options = {}) {
          return dispatch("library.workspace.export", options);
        },
      },
    },
    capture: {
      copy(payload = {}) {
        return dispatch("capture.copy", { action: "copy", ...payload });
      },
      save(payload = {}) {
        return dispatch("capture.save", { action: "save", ...payload });
      },
      annotate(payload = {}) {
        return dispatch("capture.annotate", { action: "annotate", ...payload });
      },
    },
    focus: {
      start(payload = {}) {
        return dispatch("focus.start", { action: "start", ...payload });
      },
      stop(payload = {}) {
        return dispatch("focus.stop", { action: "stop", ...payload });
      },
      complete(payload = {}) {
        return dispatch("focus.complete", { action: "complete", ...payload });
      },
    },
    devtools: {
      selectTab(tab, detail = {}) {
        return dispatch("devtools.tab.select", { action: "selectTab", tab, ...detail });
      },
      evaluate(query = "", detail = {}) {
        return dispatch("devtools.console.evaluate", {
          action: "evaluate",
          query_length: String(query || "").trim().length,
          ...detail,
        });
      },
      selectNetwork(id, detail = {}) {
        return dispatch("devtools.network.select", { action: "selectNetwork", id, ...detail });
      },
      resize(tall, detail = {}) {
        return dispatch("devtools.resize", { action: "resize", tall: Boolean(tall), ...detail });
      },
      record(detail = {}) {
        return dispatch("devtools.record", { action: "record", ...detail });
      },
      replay(detail = {}) {
        return dispatch("devtools.replay", { action: "replay", ...detail });
      },
      exportDiagnostic(bundle = {}, detail = {}) {
        return dispatch("devtools.diagnostic.export", {
          action: "export",
          safe_bundle: true,
          bundle,
          ...detail,
        });
      },
      close(detail = {}) {
        return dispatch("devtools.close", { action: "close", ...detail });
      },
    },
    tests: {
      runAll() {
        return dispatch("tests.run-all");
      },
      run(id) {
        return dispatch("tests.run", { id });
      },
      runCategory(category) {
        return dispatch("tests.run-category", { category });
      },
    },
    observability: {
      mark(name, durationMs, detail = {}) {
        const recorded = Boolean(windowLike?.__TURING_OBSERVABILITY__?.recordFeatureTiming?.(name, durationMs, detail));
        return dispatch("observability.mark", {
          name,
          duration_ms: durationMs,
          category: detail.category,
          recorded,
        });
      },
      snapshot() {
        return windowLike?.__TURING_OBSERVABILITY__?.snapshot?.() || null;
      },
    },
    resources: {
      freezeIdle(detail = {}) {
        return dispatch("resources.freeze-idle", { action: "freezeIdle", ...detail });
      },
      selectOwner(id, detail = {}) {
        return dispatch("resources.owner.select", { action: "select", id, ...detail });
      },
      toggleFreeze(id, detail = {}) {
        return dispatch("resources.freeze.toggle", { action: "toggleFreeze", id, ...detail });
      },
    },
    window: {
      close() {
        return dispatch("window.close");
      },
      minimize() {
        return dispatch("window.minimize");
      },
      toggleMaximize() {
        return dispatch("window.toggle-maximize");
      },
    },
    snapshot() {
      return {
        version: SHELL_API_VERSION,
        shell: action("snapshot") || null,
        engine: windowLike?.__TURING_ENGINE__?.snapshot?.() || null,
        runtime: windowLike?.__TURING_RUNTIME__?.snapshot?.() || null,
        observability: windowLike?.__TURING_OBSERVABILITY__?.snapshot?.() || null,
        data: windowLike?.__TURING_LIVE_DATA__?.snapshot?.() || null,
      };
    },
  };

  return Object.freeze({
    ...api,
    navigation: Object.freeze(api.navigation),
    tabs: Object.freeze(api.tabs),
    browser: Object.freeze(api.browser),
    view: Object.freeze(api.view),
    settings: Object.freeze(api.settings),
    agent: Object.freeze({
      ...api.agent,
      mode: Object.freeze(api.agent.mode),
    }),
    extensions: Object.freeze(api.extensions),
    site: Object.freeze(api.site),
    data: Object.freeze(api.data),
    library: Object.freeze({
      ...api.library,
      reading: Object.freeze(api.library.reading),
      bookmarks: Object.freeze(api.library.bookmarks),
      downloads: Object.freeze(api.library.downloads),
      workspace: Object.freeze(api.library.workspace),
    }),
    capture: Object.freeze(api.capture),
    focus: Object.freeze(api.focus),
    devtools: Object.freeze(api.devtools),
    tests: Object.freeze(api.tests),
    observability: Object.freeze(api.observability),
    resources: Object.freeze(api.resources),
    window: Object.freeze(api.window),
  });
}

export function installShellApi(windowLike = typeof window !== "undefined" ? window : null) {
  if (!windowLike) return null;
  const api = createShellApi(windowLike);
  windowLike.__TURING_SHELL_API__ = api;
  return api;
}
