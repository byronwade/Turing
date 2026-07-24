export const DEFAULT_HINT_KEYS = "asdfghjkl";
export const DEFAULT_HINT_LIMIT = 180;

function normalizedKeys(keys = DEFAULT_HINT_KEYS) {
  const unique = [];
  for (const key of String(keys || DEFAULT_HINT_KEYS).toLowerCase()) {
    if (!unique.includes(key)) unique.push(key);
  }
  return unique.length >= 2 ? unique : DEFAULT_HINT_KEYS.split("");
}

export function hintLabelForIndex(index, count, keys = DEFAULT_HINT_KEYS) {
  const alphabet = normalizedKeys(keys);
  const base = alphabet.length;
  const safeIndex = Math.max(0, Number(index) || 0);
  const safeCount = Math.max(1, Number(count) || 1);
  const minLength = safeCount <= base ? 1 : Math.ceil(Math.log(safeCount) / Math.log(base));
  let value = safeIndex;
  let label = "";
  do {
    label = alphabet[value % base] + label;
    value = Math.floor(value / base);
  } while (value > 0);
  return label.padStart(minLength, alphabet[0]);
}

export function normalizeHintKey(value = "") {
  return String(value || "").toLowerCase().replace(/\s+/g, "");
}

export function isHintCandidateVisible(candidate = {}, viewport = {}) {
  const rect = candidate.rect || candidate;
  const viewportWidth = Number(viewport.width) || 0;
  const viewportHeight = Number(viewport.height) || 0;
  const width = Number(rect.width) || Math.max(0, Number(rect.right) - Number(rect.left));
  const height = Number(rect.height) || Math.max(0, Number(rect.bottom) - Number(rect.top));
  const left = Number(rect.left) || 0;
  const top = Number(rect.top) || 0;
  if (candidate.disabled || candidate.hidden || candidate.visibility === "hidden") return false;
  if (width <= 8 || height <= 8) return false;
  if (viewportWidth && left >= viewportWidth) return false;
  if (viewportHeight && top >= viewportHeight) return false;
  return top > -4;
}

export function buildLinkHintView(candidates = [], options = {}) {
  const keys = normalizedKeys(options.keys).join("");
  const typed = normalizeHintKey(options.typed);
  const limit = Math.max(1, Math.min(Number(options.limit) || DEFAULT_HINT_LIMIT, 500));
  const viewport = options.viewport || {};
  const visible = candidates.filter((candidate) => isHintCandidateVisible(candidate, viewport));
  const capped = visible.slice(0, limit);
  const hints = capped.map((candidate, index) => ({
    ...candidate,
    k: hintLabelForIndex(index, capped.length, keys),
  }));
  const shown = typed ? hints.filter((hint) => hint.k.startsWith(typed)) : hints;
  const exact = typed ? hints.find((hint) => hint.k === typed) || null : null;
  return {
    typed,
    hints,
    shown,
    exact,
    hasPrefix: Boolean(typed && shown.length),
    totalCandidates: candidates.length,
    visibleCount: visible.length,
    renderedCount: hints.length,
    truncated: visible.length > hints.length,
  };
}

export function nextHintTypedValue(current = "", key = "") {
  if (key === "Backspace") return normalizeHintKey(current).slice(0, -1);
  if (String(key).length !== 1) return normalizeHintKey(current);
  return normalizeHintKey(current + key);
}
