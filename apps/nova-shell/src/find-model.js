export const DEFAULT_FIND_MATCH_LIMIT = 500;
export const DEFAULT_FIND_TEXT_LIMIT = 250000;

export function normalizeFindQuery(query = "") {
  return String(query).trim();
}

export function escapeFindQuery(query = "") {
  return String(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildFindTextView(text = "", query = "", options = {}) {
  const normalizedQuery = normalizeFindQuery(query);
  const matchLimit = Math.max(1, Math.min(Number(options.matchLimit) || DEFAULT_FIND_MATCH_LIMIT, 5000));
  const textLimit = Math.max(1, Math.min(Number(options.textLimit) || DEFAULT_FIND_TEXT_LIMIT, 1000000));
  const contextRadius = Math.max(0, Math.min(Number(options.contextRadius) || 28, 120));
  const sourceText = String(text || "");
  const scanned = sourceText.slice(0, textLimit);
  const view = {
    query: normalizedQuery,
    matchCount: 0,
    renderedCount: 0,
    selectedIndex: 0,
    truncated: sourceText.length > scanned.length,
    scannedChars: scanned.length,
    matches: [],
  };
  if (!normalizedQuery) return view;

  const lowerText = scanned.toLowerCase();
  const lowerQuery = normalizedQuery.toLowerCase();
  let offset = 0;
  while (offset <= lowerText.length) {
    const index = lowerText.indexOf(lowerQuery, offset);
    if (index === -1) break;
    view.matchCount += 1;
    if (view.matches.length < matchLimit) {
      const start = Math.max(0, index - contextRadius);
      const end = Math.min(scanned.length, index + normalizedQuery.length + contextRadius);
      view.matches.push({
        index,
        end: index + normalizedQuery.length,
        preview: scanned.slice(start, end).replace(/\s+/g, " ").trim(),
      });
    } else {
      view.truncated = true;
    }
    offset = index + Math.max(1, lowerQuery.length);
  }
  view.renderedCount = view.matches.length;
  view.selectedIndex = view.renderedCount ? 1 : 0;
  return view;
}

export function stepFindIndex(currentIndex = 0, matchCount = 0, direction = 1) {
  const count = Number(matchCount) || 0;
  if (count <= 0) return 0;
  const current = currentIndex > 0 ? currentIndex - 1 : 0;
  const delta = direction < 0 ? -1 : 1;
  return ((current + delta + count) % count) + 1;
}

export function findStatusText(query = "", selectedIndex = 0, renderedCount = 0, truncated = false) {
  if (!normalizeFindQuery(query)) return "";
  const count = Number(renderedCount) || 0;
  if (count <= 0) return "0/0";
  const selected = Math.max(1, Math.min(Number(selectedIndex) || 1, count));
  return `${selected}/${count}${truncated ? "+" : ""}`;
}
