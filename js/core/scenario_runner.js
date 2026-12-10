// Scenario step helpers shared by the UI player (js/ui/app.js) and the headless runner used in tests.
//
// Step schema (all optional except title and text):
//   { title, text, tab, action(sim, app), focus: { nodes?: string[], buses?: string[] },
//     camera: 'iso'|'top'|'side'|'front', select: { busId?, msgId?, errorsOnly? }, scope: boolean,
//     waitFor(sim) -> boolean, waitText, expect(sim) -> boolean (tests only), evidence }

/** Newest non-system log frame matching `select` ({ busId?, msgId?, errorsOnly? }), or null. */
export function resolveSelect(sim, select) {
  if (!select) return null;
  return sim.log.find(f => {
    if (f.isSystem) return false;
    if (select.busId && f.busId !== select.busId) return false;
    if (select.msgId && f.msgId !== select.msgId) return false;
    if (select.errorsOnly && !f.isError) return false;
    return true;
  }) || null;
}

/** The `app` handle given to step actions when no UI exists: variant switches and pause state update the sim; UI-only calls are no-ops. */
export function createStubApp(sim) {
  return {
    selectVariant(variantId) { sim.loadVehicle(sim.config.pack, variantId); },
    showTab() {},
    setPaused(paused) { sim.paused = paused; },
  };
}

/**
 * Runs every step of `scenario` against `sim` without a UI. Per step: action(sim, stubApp), tick until
 * waitFor holds or maxSimSec of sim time has passed, apply `select`, then evaluate `expect`.
 * waited = a waitFor existed and was false at first check; waitedSec = sim seconds ticked while waiting
 * (maxSimSec if it never held).
 */
export function runScenarioHeadless(sim, scenario, { maxSimSec = 5, dt = 0.02 } = {}) {
  const app = createStubApp(sim);
  const results = [];
  scenario.steps.forEach((step, i) => {
    if (step.action) step.action(sim, app);
    let waited = false;
    let waitedSec = 0;
    if (step.waitFor && !step.waitFor(sim)) {
      waited = true;
      const n = Math.round(maxSimSec / dt);
      for (let k = 0; k < n; k++) {
        sim.tick(dt);
        waitedSec = (k + 1) * dt;
        if (step.waitFor(sim)) break;
      }
      if (!step.waitFor(sim)) waitedSec = maxSimSec;
    }
    if (step.select) {
      const f = resolveSelect(sim, step.select);
      if (f) sim.selectedFrame = f;
    }
    results.push({ step: i, title: step.title, waited, waitedSec, expectOk: step.expect ? !!step.expect(sim) : null });
  });
  return results;
}
