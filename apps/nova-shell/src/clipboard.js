// `navigator.clipboard.writeText` returns a promise, so a synchronous
// try/catch around it cannot catch a rejection. Every call site that used one
// reported success even when the copy failed — and this shell runs on a
// file:// origin under Servo, where the API may be missing entirely or reject
// without transient activation. Route copies through here instead.

export const CLIPBOARD_FAILURE_MESSAGE = "Couldn't copy — clipboard unavailable";

export async function copyTextToClipboard(value) {
  const text = String(value ?? "");
  if (!text) return { ok: false, reason: "empty" };
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : null;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    return { ok: false, reason: "unavailable" };
  }
  try {
    await clipboard.writeText(text);
    return { ok: true, reason: "copied" };
  } catch (error) {
    return { ok: false, reason: error?.name === "NotAllowedError" ? "denied" : "failed" };
  }
}

// Copy and report through the shell's toast: the success message only appears
// when the text actually reached the clipboard.
export async function copyTextWithNotice(value, successMessage, note, failureMessage = CLIPBOARD_FAILURE_MESSAGE) {
  const result = await copyTextToClipboard(value);
  if (typeof note === "function") note(result.ok ? successMessage : failureMessage);
  return result;
}
