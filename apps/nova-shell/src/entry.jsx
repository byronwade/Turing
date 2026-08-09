import { bootBrowserSurfaceRect, initialBootActiveTab, mountBootShell } from "./boot-shell.jsx";
import { installEngineBridge } from "./engine-bridge.js";
import { installLiveDataReload } from "./live-data.js";
import { emitRuntimeReady, installRuntimeMetrics } from "./runtime-metrics.js";
import { installShellApi } from "./shell-api.js";

const root = document.getElementById("root");

if (!root) {
  throw new Error("Nova shell mount point is missing");
}

const runtime = installRuntimeMetrics({
  sourceSha256: __TURING_NOVA_SOURCE_SHA256__,
  tokensSha256: __TURING_NOVA_TOKENS_SHA256__,
});

try {
  mountBootShell(root);
} catch (error) {
  document.documentElement.dataset.turingBootError = error?.message || String(error);
  throw error;
}

const { bridgeEnabled } = installEngineBridge();
installShellApi();
const bootActiveTab = initialBootActiveTab();
if (document.documentElement.dataset.turingBootSurfaceRequested !== "1"
  && bootActiveTab?.url && bootActiveTab.url !== "nova://newtab") {
  const rawUrl = String(bootActiveTab.url || "").trim();
  const href = /^[a-z]+:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  let origin = null;
  try {
    origin = new URL(href).hostname.toLowerCase();
  } catch {
    origin = null;
  }
  if (origin) {
    window.__TURING_ENGINE__?.dispatch?.({
      version: 1,
      type: "browser.surface.attach",
      payload: {
        id: bootActiveTab.id,
        href,
        origin,
        mode: "native-required",
        actual_network: true,
        lifecycle: "attached",
        reason: "boot-active-tab",
        rect: bootBrowserSurfaceRect(),
      },
    });
    const nowMs = typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : NaN;
    const bootT0 = Number(window.__TURING_BOOT_T0__);
    const perfAttachMs = Number.isFinite(nowMs) && Number.isFinite(bootT0) ? nowMs - bootT0 : NaN;
    const epochAttachMs = Date.now() - Number(window.__TURING_BOOT_EPOCH_T0__ || Date.now());
    const bootSurfaceAttachMs = Number((Number.isFinite(perfAttachMs) ? perfAttachMs : epochAttachMs).toFixed(2));
    document.documentElement.dataset.turingBootSurfaceRequested = "1";
    document.documentElement.dataset.turingBootSurfaceAttachMs = String(bootSurfaceAttachMs);
    window.__TURING_OBSERVABILITY__?.recordFeatureTiming?.("browser.surface.attach.boot", bootSurfaceAttachMs, { category: "performance" });
  }
}
emitRuntimeReady(bridgeEnabled, runtime);

const fullShellScript = document.createElement("script");
fullShellScript.src = "./nova-full.js";
fullShellScript.async = true;
fullShellScript.onerror = () => {
  console.error("Nova shell failed to load");
};
document.head.appendChild(fullShellScript);
installLiveDataReload();
