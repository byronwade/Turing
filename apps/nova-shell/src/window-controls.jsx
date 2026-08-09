import React from "react";
import { Minus, Square, X } from "lucide-react";
import { PLATFORM_MACOS } from "./platform-chrome.js";

export function WindowControls({ platform, onCommand }) {
  if (platform === PLATFORM_MACOS) {
    return (
      <div className="window-controls macos" role="group" aria-label="Window controls">
        <button className="window-control mac-close" aria-label="Close window" title="Close window" onClick={() => onCommand("close")}><span /></button>
        <button className="window-control mac-min" aria-label="Minimize window" title="Minimize window" onClick={() => onCommand("minimize")}><span /></button>
        <button className="window-control mac-max" aria-label="Maximize window" title="Maximize window" onClick={() => onCommand("toggle-maximize")}><span /></button>
      </div>
    );
  }

  return (
    <div className="window-controls windows" role="group" aria-label="Window controls">
      <button className="window-control win-minimize" aria-label="Minimize window" title="Minimize window" onClick={() => onCommand("minimize")}><Minus size={12} strokeWidth={1.8} /></button>
      <button className="window-control win-maximize" aria-label="Maximize window" title="Maximize window" onClick={() => onCommand("toggle-maximize")}><Square size={10} strokeWidth={1.8} /></button>
      <button className="window-control win-close" aria-label="Close window" title="Close window" onClick={() => onCommand("close")}><X size={12} strokeWidth={1.9} /></button>
    </div>
  );
}
