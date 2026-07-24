const HISTORY_SITES = [
  ["Linear - The issue tracker built for speed", "linear.app/nova/team/active", "L"],
  ["v0.app - Generative UI", "v0.app/chat/browser-concept", "A"],
  ["Mercury Dashboard", "mercury.com/dashboard", "M"],
  ["GitHub - nova/shell - Pull Requests", "github.com/nova/shell/pulls", "G"],
  ["Figma - Nova Design System", "figma.com/file/nova-ds", "F"],
  ["Ramp - Spend management", "ramp.com/expenses", "R"],
  ["Framer Motion - Documentation", "motion.dev/docs/react-animation", "M"],
  ["Stripe Docs - Payment Intents", "stripe.com/docs/payments", "S"],
  ["Tailwind CSS v4 - Upgrade guide", "tailwindcss.com/docs/v4", "T"],
  ["MDN - content-visibility", "developer.mozilla.org/CSS/content-visibility", "M"],
  ["Supabase - Row Level Security", "supabase.com/docs/auth/rls", "S"],
  ["Hacker News", "news.ycombinator.com", "Y"],
];

export const HISTORY_RANGE_OPTIONS = [
  ["all", "All"],
  ["today", "Today"],
  ["week", "This week"],
];

export const HISTORY_WEEK_DAYS = new Set(["Today", "Yesterday", "Mon, Jul 13", "Sun, Jul 12", "Sat, Jul 11"]);
const HISTORY_DAYS = ["Today", "Today", "Today", "Yesterday", "Yesterday", "Mon, Jul 13", "Sun, Jul 12", "Sat, Jul 11"];

function historyFavicon(letter) {
  return {
    letter,
    style: {
      background: "rgba(255,255,255,.06)",
      color: "#c6c6cd",
    },
  };
}

export function createDefaultHistoryEntries(count = 400) {
  return Array.from({ length: count }, (_, index) => {
    const [title, url, letter] = HISTORY_SITES[index % HISTORY_SITES.length];
    const day = HISTORY_DAYS[Math.min(HISTORY_DAYS.length - 1, Math.floor(index / 52))];
    const hour = 23 - (index % 14);
    const minute = (index * 7) % 60;
    const displayHour = ((hour + 11) % 12) + 1;
    const period = hour < 12 ? "AM" : "PM";
    const longTitleStress = index % 40 === 27;
    const localeStress = index % 40 === 39;
    const entryTitle = longTitleStress
      ? "RFC 9110 - HTTP Semantics: a very long specification title that keeps going to prove truncation never breaks the row layout even at absurd lengths - Section 8.4.1 Content-Negotiation Weighting and Quality Values in Multi-Range Byte-Serving Responses"
      : localeStress
        ? "日本語のタイトル · emoji stress 🚀🔧🧪 · مرحبا · very-long-unbroken-token-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        : title;
    const entryUrl = longTitleStress
      ? "www.rfc-editor.org/rfc/rfc9110.html#name-content-negotiation-weighting-and-quality-values-extremely-long-anchor"
      : url;
    return {
      id: index,
      t: entryTitle,
      u: entryUrl,
      f: historyFavicon(letter),
      day,
      tm: `${displayHour}:${String(minute).padStart(2, "0")} ${period}`,
    };
  });
}

export const DEFAULT_HISTORY_ENTRIES = createDefaultHistoryEntries();

export function filterHistoryEntries(entries, { query = "", range = "all", cleared = false } = {}) {
  if (cleared) return [];
  const ql = query.trim().toLowerCase();
  return entries.filter((entry) => {
    if (range === "today" && entry.day !== "Today") return false;
    if (range === "week" && !HISTORY_WEEK_DAYS.has(entry.day)) return false;
    if (!ql) return true;
    return entry.t.toLowerCase().includes(ql) || entry.u.toLowerCase().includes(ql);
  });
}

export function historyDayTag(entries, index) {
  const entry = entries[index];
  if (!entry) return "";
  if (index > 0 && entries[index - 1]?.day === entry.day) return "";
  return entry.day.replace(/^\w+, /, "");
}

export function removeHistoryEntry(entries, id) {
  return entries.filter((entry) => entry.id !== id);
}

export function removeHistoryEntries(entries, ids) {
  const idSet = ids instanceof Set ? ids : new Set(ids);
  if (idSet.size === 0) return entries;
  return entries.filter((entry) => !idSet.has(entry.id));
}

export function toggleHistorySelection(selection, id) {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
