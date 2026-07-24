const MAX_VISIBLE_TAB_CHIPS = 6;
export const DEFAULT_BOOT_TABS = [
  { id: 1, title: "Nova - New Tab", url: "nova://newtab" },
  { id: 2, title: "Linear - The issue tracker built for speed", url: "linear.app/nova/team" },
  { id: 3, title: "Vercel - v0.app", url: "v0.app/chat" },
  { id: 5, title: "GitHub - nova-project", url: "github.com/nova/shell" },
  { id: 4, title: "Mercury - Banking for startups", url: "mercury.com/dashboard" },
  { id: 7, title: "Stripe - Invoices", url: "stripe.com/invoices" },
  { id: 6, title: "lofi beats to dispatch to - YouTube", url: "youtube.com/watch?v=jfKfPfyJRdk" },
  { id: 8, title: "intranet.wades.local", url: "intranet.wades.local" },
];
const STRESS_DOMAINS = [
  "linear.app",
  "vercel.com",
  "github.com",
  "figma.com",
  "stripe.com",
  "developer.mozilla.org",
  "supabase.com",
  "tailwindcss.com",
];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function faviconLabel(tab) {
  if (tab.url === "nova://newtab") return "T";
  return (tab.url.split("/")[0][0] || "T").toUpperCase();
}

function requestedTabCountFromLocation() {
  try {
    const count = Number(new URL(window.location.href).searchParams.get("turing_tabs") || 0);
    return Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  } catch {
    return 0;
  }
}

function createBootTabSnapshot(count, maxVisibleTabs) {
  const target = Number.isFinite(count)
    ? Math.min(1000, Math.max(DEFAULT_BOOT_TABS.length, Math.floor(count)))
    : DEFAULT_BOOT_TABS.length;
  const visibleCount = Math.min(maxVisibleTabs, target);
  const visibleTabs = [];
  for (let i = 0; i < visibleCount; i += 1) {
    if (i < DEFAULT_BOOT_TABS.length) {
      visibleTabs.push(DEFAULT_BOOT_TABS[i]);
      continue;
    }
    const domain = STRESS_DOMAINS[i % STRESS_DOMAINS.length];
    visibleTabs.push({
      id: 10000 + i,
      title: `${domain} - background tab ${i + 1}`,
      url: `${domain}/stress/${i + 1}`,
    });
  }
  return { totalTabs: target, visibleTabs, hiddenTabs: target - visibleTabs.length };
}

export function initialBootActiveTab() {
  return DEFAULT_BOOT_TABS.find((tab) => tab.id === 2) || DEFAULT_BOOT_TABS[0];
}

export function bootBrowserSurfaceRect() {
  const view = typeof document !== "undefined" && document.querySelector
    ? document.querySelector(".stage.nova.boot .view")
    : null;
  if (view && typeof view.getBoundingClientRect === "function") {
    const rect = view.getBoundingClientRect();
    return {
      x: Math.max(0, Math.floor(rect.left || 0)),
      y: Math.max(0, Math.floor(rect.top || 0)),
      width: Math.max(0, Math.floor(rect.width || 0)),
      height: Math.max(0, Math.floor(rect.height || 0)),
      units: "css-px",
      source: "boot-view-bounds",
    };
  }
  return {
    x: 0,
    y: 44,
    width: Math.max(0, Math.floor(window.innerWidth || 0)),
    height: Math.max(0, Math.floor((window.innerHeight || 0) - 44)),
    units: "css-px",
    source: "boot-fallback-bounds",
  };
}

function detectBootPlatform() {
  try {
    const forced = new URL(window.location.href).searchParams.get("turing_platform");
    if (forced === "macos" || forced === "darwin") return "macos";
    if (forced === "windows" || forced === "win32") return "windows";
  } catch {
    // Fall through to navigator.
  }
  return /mac/i.test(navigator.platform || "") ? "macos" : "windows";
}

function detectBootWindowFrame() {
  try {
    const forced = new URL(window.location.href).searchParams.get("turing_window_frame");
    if (/^(maximized|fullscreen)$/i.test(forced || "")) return "maximized";
    if (/^(windowed|rounded)$/i.test(forced || "")) return "windowed";
  } catch {
    // Boot shell uses rounded corners unless the screenshot/runtime harness forces maximized.
  }
  return "windowed";
}

function controlsHtml(platform) {
  if (platform === "macos") {
    return `<div class="window-controls macos" aria-label="Window controls">
      <button aria-label="Close window"></button>
      <button aria-label="Minimize window"></button>
      <button aria-label="Maximize window"></button>
    </div>`;
  }
  return `<div class="window-controls windows" aria-label="Window controls">
    <button aria-label="Minimize window">-</button>
    <button aria-label="Maximize window">[]</button>
    <button aria-label="Close window">x</button>
  </div>`;
}

export function mountBootShell(root) {
  const platform = detectBootPlatform();
  const frame = detectBootWindowFrame();
  const requestedCount = Math.max(DEFAULT_BOOT_TABS.length, requestedTabCountFromLocation());
  const { totalTabs, visibleTabs, hiddenTabs } = createBootTabSnapshot(requestedCount, MAX_VISIBLE_TAB_CHIPS);
  window.__TURING_RUNTIME__?.markShellReady?.({
    tabCount: totalTabs,
    visibleTabCount: visibleTabs.length,
  });
  const tabHtml = visibleTabs.map((tab, index) => `<div class="ttab${index === 1 ? " on" : ""}" data-id="${tab.id}" title="${escapeHtml(tab.title)}">
    <span class="tst">${escapeHtml(faviconLabel(tab))}</span>
    <span class="ttl">${escapeHtml(index === 1 ? tab.url : tab.title)}</span>
  </div>`).join("");
  root.innerHTML = `<div class="stage nova boot ${frame}" data-platform="${platform}" data-window-frame="${frame}" data-tab-count="${totalTabs}" data-visible-tab-count="${visibleTabs.length}">
    <div class="top">
      <div class="drag-strip" aria-hidden="true"></div>
      ${controlsHtml(platform)}
      <div class="drag-rail" aria-hidden="true"></div>
      <div class="nav" aria-label="Navigation">
        <button aria-label="Back">&lt;</button>
        <button aria-label="Forward">&gt;</button>
        <button aria-label="Reload">R</button>
      </div>
      <div class="strip" aria-label="Tabs">
        ${tabHtml}
        ${hiddenTabs > 0 ? `<button class="ovf" title="${hiddenTabs} more tabs"><span>v</span><span class="mono">${hiddenTabs}</span></button>` : ""}
        <button class="newtab" aria-label="New tab">+</button>
      </div>
    </div>
    <div class="view"></div>
  </div>`;
}
