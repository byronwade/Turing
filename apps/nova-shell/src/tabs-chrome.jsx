import React, { memo, useState } from "react";
import { ChevronDown, Pin, Search, Volume2, VolumeX, X } from "lucide-react";
import { SiteLock, UrlText } from "./navigation-chrome.jsx";

const NEW_TAB_TITLE_STYLE = { color: "var(--tx3)" };
const RENAME_STYLE = { minWidth: 140 };

export const FavImg = memo(function FavImg({ d, size = 12, remoteFavicons = true }) {
  const [err, setErr] = useState(false);
  if (err || !d || !d.includes(".")) return <i className="tdot" style={{ background: "var(--c4)" }} />;
  if (!remoteFavicons) return <i className="tdot" style={{ background: "var(--c4)" }} />;
  return <img className="tfav" width={size} height={size} loading="lazy" decoding="async"
    src={"https://www.google.com/s2/favicons?domain=" + d + "&sz=32"} alt="" onError={() => setErr(true)} />;
});

export const TopTabRenameChip = memo(function TopTabRenameChip({
  tab,
  onCommit,
  onCancel,
}) {
  return (
    <div className="ttab on" style={RENAME_STYLE}>
      <input autoFocus className="rn" defaultValue={tab.label || tab.title}
        onKeyDown={(event) => {
          if (event.key === "Enter") onCommit(event.target.value.trim());
          if (event.key === "Escape") onCancel();
        }}
        onBlur={(event) => onCommit(event.target.value.trim())} />
    </div>
  );
});

export const TopTabChip = memo(function TopTabChip({
  tab,
  tabIndex,
  active,
  activeUrl,
  isNewTab,
  addressInTab = true,
  className,
  title,
  agentWaiting,
  agentActive,
  modifierHeld,
  remoteFavicons,
  onPointerDown,
  onPointerMove,
  onContextMenu,
  onClick,
  onMouseDown,
  onMouseUp,
  onMouseLeave,
  onSecurityClick,
  onAudioToggle,
  onClose,
}) {
  const domain = String(tab.url || "").split("/")[0];
  const showAddress = active && addressInTab;
  return (
    <div className={className}
      data-id={tab.id} data-flip={"t" + tab.id}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onContextMenu={onContextMenu}
      onClick={onClick}
      onMouseDown={onMouseDown}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseLeave}
      title={title}>
      {/* Decorative (favicon/spinner) except when it holds the mute button —
          hiding a focusable control from assistive tech makes it unusable. */}
      <span className="tst" aria-hidden={tab.audio ? undefined : true}>
        {showAddress && tab.status !== "loading" && <span className="tsearch"><Search size={10.5} /></span>}
        {tab.status === "loading" ? <i className="tspin" />
        : tab.status === "error" ? <i className="terr" title="Couldn’t load — click to retry" />
        : tab.pin ? <Pin size={10} color="var(--tx3)" />
        : tab.audio ? (
          <button className="aud"
            title={tab.audio === "muted" ? "Auto-muted — tap to unmute" : "Playing — tap to mute"}
            aria-label={tab.audio === "muted" ? "Unmute tab" : "Mute tab"}
            onClick={onAudioToggle}>
            {tab.audio === "muted" ? <VolumeX size={11} /> : <Volume2 size={11} color="var(--ac)" />}
          </button>
        ) : <FavImg d={domain} remoteFavicons={remoteFavicons} />}
      </span>
      {agentActive && (
        <span className="agdot" title={agentWaiting ? "Agent is waiting for you to approve a step" : "An agent is working on this tab"} aria-hidden />
      )}
      {modifierHeld && tabIndex < 9 && <span className="numhint">{tabIndex + 1}</span>}
      {showAddress && !isNewTab && <SiteLock secure={tab.secure !== false} onSecurity={onSecurityClick} />}
      {showAddress ? (isNewTab ? <span className="ttl" style={NEW_TAB_TITLE_STYLE}>Search or enter address</span> : <UrlText url={activeUrl} />) : <span className="ttl">{tab.label || tab.title}</span>}
      {showAddress && <span className="kbd">⌘K</span>}
      {!tab.pin && <button className="xc" onClick={onClose} aria-label="Close tab"><X size={12} /></button>}
    </div>
  );
});

export const TopTabFoldedGroup = memo(function TopTabFoldedGroup({
  groupId,
  name,
  color,
  count,
  agentActive,
  agentWaiting,
  onPointerDown,
  onClick,
}) {
  return (
    <div className={"ttab fold" + (agentActive ? (agentWaiting ? " agentwait" : " agenton") : "")}
      data-gid={groupId} data-flip={"g" + groupId}
      role="button" tabIndex={0} aria-expanded={false}
      title={name + " — " + count + " tabs · click to expand" + (agentActive ? (agentWaiting ? " · agent needs your approval inside" : " · an agent is working in here") : "")}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (onClick) onClick(event); } }}>
      <span className="tst"><i className="gdot" style={{ background: color }} /></span>
      <span className="ttl">{name}</span>
      {agentActive && <span className="agdot" aria-hidden />}
      <span className="fold-n mono">{count}</span>
      <span className="fold-x"><ChevronDown size={11} /></span>
    </div>
  );
});

export const TopTabGroupRun = memo(function TopTabGroupRun({
  groupId,
  name,
  color,
  agentActive,
  onPointerDown,
  onMouseEnter,
  onMouseLeave,
  onClick,
  children,
}) {
  return (
    <div className="trun" data-flip={"g" + groupId} style={{ "--gc": color }}>
      <button className={"gpill" + (agentActive ? " agenton" : "")}
        title={name + " — click to collapse · drag to move the group"}
        onPointerDown={onPointerDown}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        onClick={onClick}>{name}<ChevronDown size={9} className="gp-c" /></button>
      {children}
    </div>
  );
});
