import { h, render } from "preact";
import Nova from "../../../docs/ui-runtime/design-lab/turing-nova-design-source.jsx";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Nova shell mount point is missing");
}

root.replaceChildren();
render(h(Nova, null), root);
window.__TURING_RUNTIME__?.markFullShellReady?.();
