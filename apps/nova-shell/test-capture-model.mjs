import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import {
  buildCaptureRequest,
  buildCaptureView,
  captureDimensionsForMode,
  normalizeCaptureAction,
  normalizeCaptureDomain,
  normalizeCaptureMode,
} from "./src/capture-model.js";

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function measure(name, fn, limitMs) {
  const started = performance.now();
  const value = fn();
  const ms = performance.now() - started;
  assert.ok(ms <= limitMs, `${name} took ${ms.toFixed(3)}ms, expected <= ${limitMs}ms`);
  return { value, ms: Number(ms.toFixed(3)) };
}

test("capture mode, action, and domain normalization are stable", () => {
  assert.equal(normalizeCaptureMode("FULL"), "full");
  assert.equal(normalizeCaptureMode("screen"), "visible");
  assert.equal(normalizeCaptureAction("ANNOTATE"), "annotate");
  assert.equal(normalizeCaptureAction("print"), "copy");
  assert.equal(normalizeCaptureDomain("https://Docs.Example.com/page?q=1"), "docs.example.com");
  assert.equal(normalizeCaptureDomain("nova://newtab"), null);
});

test("capture dimensions follow visible, full-page, and region modes", () => {
  assert.deepEqual(captureDimensionsForMode("visible", { width: 1000, height: 600 }), {
    width: 1000,
    height: 600,
    label: "1000 x 600",
  });
  assert.deepEqual(captureDimensionsForMode("full", { width: 1000, height: 600 }, { width: 980, height: 3200 }), {
    width: 980,
    height: 3200,
    label: "980 x 3200",
  });
  assert.deepEqual(captureDimensionsForMode("region", null, null, { width: 320, height: 180 }), {
    width: 320,
    height: 180,
    label: "320 x 180",
  });
  assert.equal(captureDimensionsForMode("region").label, "drag to select");
});

test("capture view exposes renderable modes and region-required state", () => {
  const view = buildCaptureView({ mode: "region" });
  assert.equal(view.mode, "region");
  assert.equal(view.modes.length, 3);
  assert.equal(view.regionRequired, true);
  assert.equal(view.previewLabel, "drag to select");
});

test("capture requests emit typed host commands with bounded metadata only", () => {
  const request = buildCaptureRequest({
    action: "save",
    mode: "full",
    domain: "example.com/path",
    viewport: { width: 1440, height: 780 },
    documentSize: { width: 1440, height: 4200 },
  });
  assert.equal(request.commandType, "capture.save");
  assert.deepEqual(request.payload, {
    action: "save",
    mode: "full",
    domain: "example.com",
    width: 1440,
    height: 4200,
    region_required: false,
  });
  assert.equal(JSON.stringify(request).includes("data:image"), false);
});

test("large capture request batches stay cheap for automation stress", () => {
  const { value, ms } = measure("buildCaptureRequest(100000)", () => {
    let regionRequired = 0;
    for (let index = 0; index < 100000; index += 1) {
      const request = buildCaptureRequest({
        action: index % 3 === 0 ? "copy" : index % 3 === 1 ? "save" : "annotate",
        mode: index % 3 === 0 ? "visible" : index % 3 === 1 ? "full" : "region",
        domain: `site-${index}.example.com/path`,
        viewport: { width: 1440, height: 780 },
        documentSize: { width: 1440, height: 4200 },
      });
      if (request.payload.region_required) regionRequired += 1;
    }
    return regionRequired;
  }, 120);
  assert.equal(value, 33333);
  return { ms };
});

const started = performance.now();
const results = [];
for (const item of tests) {
  const testStarted = performance.now();
  try {
    const extra = item.fn() || {};
    results.push({
      name: item.name,
      status: "passed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      ...extra,
    });
  } catch (error) {
    results.push({
      name: item.name,
      status: "failed",
      duration_ms: Number((performance.now() - testStarted).toFixed(3)),
      error: error.stack || error.message || String(error),
    });
  }
}

const failed = results.filter((result) => result.status === "failed");
console.log(JSON.stringify({
  total: results.length,
  passed: results.length - failed.length,
  failed: failed.length,
  duration_ms: Number((performance.now() - started).toFixed(3)),
  results,
}, null, 2));

if (failed.length) process.exit(1);
