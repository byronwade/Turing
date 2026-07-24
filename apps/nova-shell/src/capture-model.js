export const CAPTURE_ACTIONS = Object.freeze(["copy", "save", "annotate"]);

export const CAPTURE_MODES = Object.freeze([
  Object.freeze({ id: "visible", title: "Visible area", description: "What you can see right now" }),
  Object.freeze({ id: "full", title: "Full page", description: "Scrolls and stitches the whole document" }),
  Object.freeze({ id: "region", title: "Selection", description: "Drag a box over the part you want" }),
]);

const MODE_SET = new Set(CAPTURE_MODES.map((mode) => mode.id));
const ACTION_SET = new Set(CAPTURE_ACTIONS);

export function normalizeCaptureMode(mode) {
  const value = String(mode || "").toLowerCase();
  return MODE_SET.has(value) ? value : "visible";
}

export function normalizeCaptureAction(action) {
  const value = String(action || "").toLowerCase();
  return ACTION_SET.has(value) ? value : "copy";
}

export function normalizeCaptureDomain(domain) {
  const raw = String(domain || "").trim().toLowerCase();
  if (!raw || raw.startsWith("nova://")) return null;
  if (!raw.includes("://")) {
    const host = raw.split(/[/?#]/, 1)[0];
    if (host && !host.includes("@") && !host.includes(":")) return host;
  }
  try {
    const parsed = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? new URL(raw) : new URL(`https://${raw}`);
    return parsed.hostname;
  } catch {
    return raw.split(/[/?#]/, 1)[0] || null;
  }
}

function positiveInteger(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return fallback;
  return Math.round(number);
}

export function captureDimensionsForMode(mode, viewport = {}, documentSize = {}, region = null) {
  const normalizedMode = normalizeCaptureMode(mode);
  const safeViewport = viewport || {};
  const safeDocumentSize = documentSize || {};
  const viewportWidth = positiveInteger(safeViewport.width, 1440);
  const viewportHeight = positiveInteger(safeViewport.height, 780);
  const documentWidth = positiveInteger(safeDocumentSize.width, viewportWidth);
  const documentHeight = positiveInteger(safeDocumentSize.height, Math.max(viewportHeight, 4200));
  if (normalizedMode === "full") {
    return { width: documentWidth, height: documentHeight, label: `${documentWidth} x ${documentHeight}` };
  }
  if (normalizedMode === "region") {
    const width = positiveInteger(region?.width, 0);
    const height = positiveInteger(region?.height, 0);
    if (width > 0 && height > 0) return { width, height, label: `${width} x ${height}` };
    return { width: 0, height: 0, label: "drag to select" };
  }
  return { width: viewportWidth, height: viewportHeight, label: `${viewportWidth} x ${viewportHeight}` };
}

export function buildCaptureView({ mode = "visible", viewport, documentSize, region } = {}) {
  const normalizedMode = normalizeCaptureMode(mode);
  const dimensions = captureDimensionsForMode(normalizedMode, viewport, documentSize, region);
  return {
    mode: normalizedMode,
    modes: CAPTURE_MODES,
    dimensions,
    previewLabel: dimensions.label,
    regionRequired: normalizedMode === "region" && dimensions.width === 0,
  };
}

export function buildCaptureRequest({ action = "copy", mode = "visible", domain = "", viewport, documentSize, region } = {}) {
  const normalizedAction = normalizeCaptureAction(action);
  const normalizedMode = normalizeCaptureMode(mode);
  const dimensions = captureDimensionsForMode(normalizedMode, viewport, documentSize, region);
  return {
    commandType: `capture.${normalizedAction}`,
    payload: {
      action: normalizedAction,
      mode: normalizedMode,
      domain: normalizeCaptureDomain(domain),
      width: dimensions.width,
      height: dimensions.height,
      region_required: normalizedMode === "region" && dimensions.width === 0,
    },
  };
}
