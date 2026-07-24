export const PLATFORM_WINDOWS = "windows";
export const PLATFORM_MACOS = "macos";
export const SUPPORTED_PLATFORMS = new Set([PLATFORM_WINDOWS, PLATFORM_MACOS]);

function platformFromForcedValue(value) {
  if (/^(macos|darwin|mac)$/i.test(value || "")) return PLATFORM_MACOS;
  if (/^win/i.test(value || "")) return PLATFORM_WINDOWS;
  return null;
}

export function detectHostPlatform(locationLike, navigatorLike) {
  const locationSource = locationLike ?? (typeof window !== "undefined" ? window.location : null);
  const navigatorSource = navigatorLike ?? (typeof navigator !== "undefined" ? navigator : {});
  if (locationSource) {
    try {
      const forced = new URL(locationSource.href).searchParams.get("turing_platform");
      const platform = platformFromForcedValue(forced);
      if (platform) return platform;
    } catch {
      // Platform detection is best-effort; defaulting to Windows keeps Linux safe for now.
    }
  }

  const hostPlatform = String(
    navigatorSource.userAgentData?.platform
      || navigatorSource.platform
      || navigatorSource.userAgent
      || "",
  ).toLowerCase();
  if (hostPlatform.includes("mac") || hostPlatform.includes("darwin")) return PLATFORM_MACOS;
  if (hostPlatform.includes("win")) return PLATFORM_WINDOWS;
  return PLATFORM_WINDOWS;
}

export function isWindowMaximizedLike(windowLike, screenLike) {
  const viewportSource = windowLike ?? (typeof window !== "undefined" ? window : null);
  const screenSource = screenLike ?? (typeof screen !== "undefined" ? screen : null);
  if (!viewportSource || !screenSource) return false;
  const viewportWidth = viewportSource.outerWidth || viewportSource.innerWidth;
  const viewportHeight = viewportSource.outerHeight || viewportSource.innerHeight;
  const screenWidth = screenSource.availWidth || screenSource.width;
  const screenHeight = screenSource.availHeight || screenSource.height;
  if (!viewportWidth || !viewportHeight || !screenWidth || !screenHeight) return false;
  return Math.abs(viewportWidth - screenWidth) <= 2 && Math.abs(viewportHeight - screenHeight) <= 2;
}

export function windowFrameState(maximized) {
  return maximized ? "maximized" : "windowed";
}

export function forcedWindowFrameState(locationLike) {
  const locationSource = locationLike ?? (typeof window !== "undefined" ? window.location : null);
  if (!locationSource) return null;
  try {
    const forced = new URL(locationSource.href).searchParams.get("turing_window_frame");
    if (/^(maximized|fullscreen)$/i.test(forced || "")) return "maximized";
    if (/^(windowed|rounded)$/i.test(forced || "")) return "windowed";
  } catch {
    // Frame overrides are only for deterministic harnesses; runtime falls back to size detection.
  }
  return null;
}

export function runtimeWindowFrameState(locationLike, windowLike, screenLike) {
  return forcedWindowFrameState(locationLike) || windowFrameState(isWindowMaximizedLike(windowLike, screenLike));
}

export function windowCommandType(action) {
  return `window.${action}`;
}
