export function clampNumber(value, min, max, fallback = min) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

export function calculateVirtualWindow({
  scrollTop = 0,
  viewportHeight = 0,
  rowHeight = 1,
  count = 0,
  overscan = 6,
} = {}) {
  const total = Math.max(0, Math.floor(Number(count) || 0));
  const row = clampNumber(rowHeight, 1, 10000, 1);
  const viewport = clampNumber(viewportHeight, 0, 100000, 0);
  const top = clampNumber(scrollTop, 0, Math.max(0, total * row), 0);
  const scan = Math.max(0, Math.floor(Number(overscan) || 0));
  const start = Math.max(0, Math.floor(top / row) - scan);
  const end = Math.min(total, Math.ceil((top + viewport) / row) + scan);
  const rendered = Math.max(0, end - start);
  const pad = total * row;
  return {
    start,
    end,
    rendered,
    pad,
    before: start * row,
    after: Math.max(0, pad - end * row),
  };
}

export function virtualSlice(items = [], windowState = {}) {
  const start = clampNumber(windowState.start, 0, items.length, 0);
  const end = clampNumber(windowState.end, start, items.length, start);
  return items.slice(start, end);
}

export function renderedWindowBudget({
  viewportHeight = 0,
  rowHeight = 1,
  overscan = 6,
} = {}) {
  const row = clampNumber(rowHeight, 1, 10000, 1);
  const viewport = clampNumber(viewportHeight, 0, 100000, 0);
  const scan = Math.max(0, Math.floor(Number(overscan) || 0));
  // calculateVirtualWindow still renders the row straddling scrollTop even when
  // the viewport measures zero (first paint, a collapsed pane), so the budget
  // has to allow for it or it under-reports what the list actually renders.
  return Math.ceil(viewport / row) + 1 + scan * 2;
}
