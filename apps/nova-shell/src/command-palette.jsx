import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, Ban, Bookmark, BookOpen, Camera, Circle, Code, Columns2, Command,
  Cookie, CornerDownLeft, Dices, Download, Eye, FileCode, FileText, Gauge,
  Gavel, Globe, History as HistoryIcon, KeyRound, Layers, LayoutGrid, Link,
  Palette, Plug, Plus, Puzzle, Radio, RefreshCw, RotateCw, ScrollText, Search,
  Settings, Shield, ShieldCheck, SlidersHorizontal, Sparkles, Terminal, Trash2,
  Wifi,
} from "lucide-react";
import {
  QUICK_COMMAND_ACTIONS,
  buildCommandActionPanelView,
  buildCommandDetailView,
  buildCommandItemActions,
  buildCommandPaletteFooterView,
  buildCommandPaletteList,
  buildCommandRenderRows,
  clampCommandSelection,
  commandPaletteKeyAction,
  dispatchCommandAction,
  dispatchCommandItemAction,
  dispatchQuickCommandAction,
  parseCommandDestination,
} from "./command-palette-model.js";

const COMMAND_ICON_MAP = {
  Activity, Ban, Bookmark, BookOpen, Camera, Circle, Code, Columns2, Command, Cookie,
  CornerDownLeft, Dices, Download, Eye, FileCode, FileText, Gauge, Gavel, Globe,
  HistoryIcon, KeyRound, Layers, LayoutGrid, Link, Palette, Plug, Plus, Puzzle,
  Radio, RefreshCw, RotateCw, ScrollText, Search, Settings, Shield, ShieldCheck,
  SlidersHorizontal, Sparkles, Terminal, Trash2, Wifi,
};

function commandIcon(name) {
  return COMMAND_ICON_MAP[name] || Command;
}

function hiText(text, query) {
  if (!query) return text;
  const source = String(text || "");
  const index = source.toLowerCase().indexOf(query);
  if (index === -1) return source;
  return <>{source.slice(0, index)}<b className="hl">{source.slice(index, index + query.length)}</b>{source.slice(index + query.length)}</>;
}

export function CommandPalette({
  q,
  setQ,
  sel,
  setSel,
  close,
  go,
  openDock,
  openShortcuts,
  dev,
  onHints,
  onTabSearch,
  onSide,
  onTaskm,
  onCapture,
  onFocus,
  onSiteCtl,
  onApprovals,
  onZen,
  onTidy,
  onNavigate,
  onSession,
  onZenTimer,
  tabs,
  activeId,
  onSwitchTab,
  closed,
  onReopenAt,
  onCopy,
  onReader,
  onFind,
  onSplit,
  onOpenNew,
  onCloseTab,
  onNewTab,
  shieldOn,
  onTheme,
  onMark,
  onAI,
  onOrganize,
  onSpace,
  onLater,
  onBoost,
  onTranslate,
  onLittleWin,
  onInspector,
  onHardReload,
  onCopyCurl,
  onClearSiteData,
  onPrivateTab,
  layouts,
  splitOpen,
  onSaveLayout,
  onApplyLayout,
  onForgetLayout,
  history = [],
  quicks = [],
}) {
  const [acts, setActs] = useState(false);
  const inputRef = useRef(null);
  // Focus the query field when the palette opens. The bare `autoFocus`
  // attribute is unreliable for a modal that mounts on demand — browsers skip
  // autofocus for backgrounded/hidden documents and the timing races paint — so
  // drive it explicitly on mount (the same requestAnimationFrame focus pattern
  // the shell uses elsewhere) instead of relying on the attribute alone.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (inputRef.current) inputRef.current.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  const list = useMemo(() => buildCommandPaletteList({
    query: q,
    dev,
    tabs: tabs || [],
    activeId,
    closed: closed || [],
    layouts: layouts || [],
    splitOpen,
    history,
    quicks,
  }), [q, dev, tabs, activeId, closed, layouts, splitOpen, history, quicks]);

  useEffect(() => {
    const next = clampCommandSelection(sel, list.length);
    if (next !== sel) setSel(next);
  }, [list.length, sel, setSel]);

  const run = (command) => {
    if (!command) return;
    const action = parseCommandDestination(command[4]);
    const result = dispatchCommandAction(action, {
      navigate: onNavigate,
      switchTab: onSwitchTab,
      reopenClosed: onReopenAt,
      copy: onCopy,
      hardReload: onHardReload,
      copyCurl: onCopyCurl,
      clearSiteData: onClearSiteData,
      privateTab: onPrivateTab,
      reader: onReader,
      find: onFind,
      hints: onHints,
      tabSearch: onTabSearch,
      side: onSide,
      taskManager: onTaskm,
      capture: onCapture,
      focus: onFocus,
      siteControls: onSiteCtl,
      approvals: onApprovals,
      split: onSplit,
      theme: onTheme,
      bookmark: onMark,
      ai: onAI,
      organize: onOrganize,
      translate: onTranslate,
      space: onSpace,
      later: onLater,
      littleWindow: onLittleWin,
      inspector: onInspector,
      boost: onBoost,
      zenTimer: onZenTimer,
      session: onSession,
      shellView: go,
      openDock,
      shortcuts: openShortcuts,
      zen: onZen,
      tidy: onTidy,
      applyLayout: onApplyLayout,
      saveLayout: onSaveLayout,
    });
    if (result.closePalette) close();
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      const action = commandPaletteKeyAction({ key: event.key, selection: sel, listLength: list.length });
      if (!action.preventDefault) return;
      event.preventDefault();
      if (action.submit) run(list[action.selection]);
      else if (action.selection !== sel) setSel(action.selection);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [list, sel, setSel]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setActs((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => { setActs(false); }, [sel, q]);

  const itemActions = (command) => {
    return buildCommandItemActions(command).map((action) => ({
      l: action.label,
      f: () => {
        const result = dispatchCommandItemAction(action, {
          runCommand: run,
          splitTab: onSplit,
          closeTab: onCloseTab,
          openNew: onOpenNew,
          forgetLayout: onForgetLayout,
        });
        if (result.closeActions) setActs(false);
      },
    }));
  };

  const selItem = list[sel];
  const rows = useMemo(() => buildCommandRenderRows(list), [list]);
  const selectedDetail = useMemo(() => buildCommandDetailView(selItem), [selItem]);
  const selectedActions = itemActions(selItem);
  const actionPanelView = buildCommandActionPanelView({
    actionsOpen: acts,
    selectedCommand: selItem,
    actions: selectedActions,
  });
  const tabCount = (tabs || []).length;
  const footerView = useMemo(() => buildCommandPaletteFooterView({
    tabCount,
    shieldOn,
  }), [tabCount, shieldOn]);
  const quickHandlers = { newTab: onNewTab, copy: onCopy, reader: onReader, split: () => onSplit(), zen: onZen };
  const query = q.trim().toLowerCase();

  return (
    <div className="cmdveil" onClick={close}>
      <div className="cmd warm" onClick={(event) => event.stopPropagation()}>
        <div className="cmd-in">
          <div className="cin-ic"><Search size={18} /></div>
          <input ref={inputRef} autoFocus placeholder="Search, type an address, do anything…" value={q}
            onChange={(event) => { setQ(event.target.value); setSel(0); }} />
          <span className="cin-esc mono">esc</span>
        </div>
        <div className="cmd-quick">
          {QUICK_COMMAND_ACTIONS.map(([label, iconName, action]) => {
            const Icon = commandIcon(iconName);
            return (
              <button key={label} className="qa" onClick={() => dispatchQuickCommandAction(action, quickHandlers)}><Icon size={13} /> {label}</button>
            );
          })}
        </div>
        <div className="cmd-body">
          <div className="cmd-list">
            {list.length === 0 && <div style={{ padding: 24, textAlign: "center", color: "var(--wtx3)" }}>No matches — press ↵ to search the web.</div>}
            {rows.map((row) => {
              const Icon = commandIcon(row.iconName);
              return (
                <div key={row.key}>
                  {row.groupLabel && <div className="cmd-grp">{row.groupLabel}{row.groupCount > 1 && <span className="gc">{row.groupCount}</span>}</div>}
                  <div className={"cmd-it" + (row.index === sel ? " sel" : "") + (row.isAnswer ? " ans" : "")} onMouseEnter={() => setSel(row.index)} onClick={() => run(row.command)}>
                    <div className="ci"><Icon size={16} /></div>
                    <div className="ct">{hiText(row.title, query)}<div className="cs">{hiText(row.subtitle, query)}</div></div>
                    <span className={"tag2" + (row.tagIsShortcut ? " kb" : "")}>{row.tag}</span>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="cmd-detail">
            {!selectedDetail.empty ? (() => {
              const Icon = commandIcon(selectedDetail.iconName);
              return (
                <>
                  <div className="cd-ic"><Icon size={26} /></div>
                  <div className="cd-t">{selectedDetail.title}</div>
                  <div className="cd-s">{selectedDetail.subtitle}</div>
                  {selectedDetail.preview && (
                    <div className="cd-prev">
                      <div className="cd-pl" style={{ width: "62%" }} /><div className="cd-pl" style={{ width: "88%" }} />
                      <div className="cd-pl" style={{ width: "74%" }} /><div className="cd-pl" style={{ width: "40%" }} />
                    </div>
                  )}
                  <div className="cd-meta">
                    {selectedDetail.metaRows.map((row) => (
                      <div className="cd-row" key={row.label}><span>{row.label}</span><b className={row.mono ? "mono" : ""}>{row.value}</b></div>
                    ))}
                  </div>
                </>
              );
            })() : <div className="cd-s">Nothing selected</div>}
            {actionPanelView.visible && (
              <div className="actpanel">
                <div className="ap-t">{actionPanelView.title}</div>
                {actionPanelView.actions.map((action) => <button key={action.l} className="ap-i" onClick={action.f}>{action.l}</button>)}
              </div>
            )}
          </div>
        </div>
        <div className="cmd-foot">
          <span className="cf-brand"><span className="cf-dot" /> {footerView.brand}</span>
          <span>{footerView.status}</span>
          <span style={{ marginLeft: "auto" }}>{footerView.openLabel} <b>{footerView.openKey}</b></span>
          <button className="cf-act" onClick={() => setActs((value) => !value)}>{footerView.actionsLabel} <b>{footerView.actionsKey}</b></button>
        </div>
      </div>
    </div>
  );
}
