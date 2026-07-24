import React, { memo } from "react";
import { Lock, Unlock } from "lucide-react";

const ADDRESS_TEXT_STYLE = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  color: "var(--tx3)",
};

const URL_TEXT_STYLE = {
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const URL_PATH_STYLE = { color: "var(--tx2)" };

const CENTER_ADDRESS_STYLE = {
  flex: "0 1 auto",
  maxWidth: 420,
  padding: "0 14px",
};

export const UrlText = memo(function UrlText({ url }) {
  const value = String(url || "");
  const index = value.indexOf("/");
  const domain = index === -1 ? value : value.slice(0, index);
  const path = index === -1 ? "" : value.slice(index);
  return <span className="ttl mono" style={URL_TEXT_STYLE}>{domain}<span style={URL_PATH_STYLE}>{path}</span></span>;
});

// Shared connection-security lock, rendered in both chrome layouts (the
// address bar in "normal" and the active tab chip in "minimal"). With an
// onSecurity handler it becomes a keyboard-operable button that opens the
// site-details popover; without one it is a plain status icon.
export const SiteLock = memo(function SiteLock({ secure = true, onSecurity }) {
  const icon = secure
    ? <Lock size={11} color="var(--good)" />
    : <Unlock size={11} color="var(--tx3)" />;
  if (!onSecurity) return icon;
  const activate = (event) => { event.stopPropagation(); onSecurity(event); };
  return (
    <span className="site-lock" role="button" tabIndex={0}
      title={secure ? "Connection is secure — view site details" : "Not secure — view site details"}
      onClick={activate}
      onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(event); } }}>{icon}</span>
  );
});

export const AddressButton = memo(function AddressButton({
  isNewTab,
  url,
  secure = true,
  onOpen,
  onSecurity,
  centered = false,
}) {
  const title = isNewTab
    ? "Search or enter address · ⌘K"
    : secure
      ? "Connection is secure · ⌘K to edit"
      : "Not secure — this connection is not encrypted · ⌘K to edit";
  return (
    <button className="site" style={centered ? CENTER_ADDRESS_STYLE : undefined} onClick={onOpen} title={title}>
      {!isNewTab && <SiteLock secure={secure} onSecurity={onSecurity} />}
      {isNewTab ? <span style={ADDRESS_TEXT_STYLE}>Search or enter address</span> : <UrlText url={url} />}
      <span className="kbd">⌘K</span>
    </button>
  );
});

export const ZoomChip = memo(function ZoomChip({ zoom, onReset }) {
  if (!zoom || Math.abs(zoom - 1) <= 0.01) return null;
  return (
    <button className="zoomchip mono" title="Reset zoom (⌘0)" onClick={onReset}>{Math.round(zoom * 100)}%</button>
  );
});
