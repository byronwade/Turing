const DEFAULT_LOAD_DISPATCH_BUDGET_MS = 10;

function nowMs() {
  const perf = globalThis.performance;
  return perf && typeof perf.now === "function" ? perf.now() : Date.now();
}

function observabilityTarget() {
  return globalThis.window?.__TURING_OBSERVABILITY__ || globalThis.__TURING_OBSERVABILITY__ || null;
}

export function recordShellLoadDispatchTiming(name, startedMs, detail = {}) {
  const durationMs = Math.max(0, nowMs() - Number(startedMs || 0));
  observabilityTarget()?.recordFeatureTiming?.(name, durationMs, {
    category: "performance",
    budgetMs: detail.budgetMs || DEFAULT_LOAD_DISPATCH_BUDGET_MS,
    ...detail,
  });
  return Number(durationMs.toFixed(3));
}

export function measureShellLoadDispatch(name, operation, detail = {}) {
  const startedMs = nowMs();
  try {
    const value = operation();
    return {
      value,
      durationMs: recordShellLoadDispatchTiming(name, startedMs, detail),
    };
  } catch (error) {
    recordShellLoadDispatchTiming(name, startedMs, { ...detail, failed: true });
    throw error;
  }
}

export function shellLoadDispatchBudgetMs() {
  return DEFAULT_LOAD_DISPATCH_BUDGET_MS;
}
