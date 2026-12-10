// Scenario step schema helpers and the headless scenario runner.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { getVehiclePack, listVehiclePacks } from '../js/vehicles/index.js';
import { runScenarioHeadless, resolveSelect } from '../js/core/scenario_runner.js';

console.log('Running scenario runner tests...\n');

test('every scenario of every pack runs headless: waits resolve and expects hold', () => {
  for (const pack of listVehiclePacks()) for (const v of pack.variants) {
    const sim = new BusSimEngine(); sim.loadVehicle(pack, v.id);
    for (const sc of sim.config.scenarios) {
      for (const r of runScenarioHeadless(sim, sc)) {
        assert.notEqual(r.expectOk, false, `${pack.id}/${v.id}/${sc.id} step ${r.step} "${r.title}" expect failed`);
        assert.ok(!r.waited || r.waitedSec < 5, `${sc.id} step ${r.step} never satisfied waitFor`);
      }
    }
  }
});

test('Typhoon and UH-60 include the four bus-teaching walkthroughs', () => {
  for (const [packId, variantId] of [['typhoon', 'tranche3a'], ['uh60', 'uh60m']]) {
    const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack(packId), variantId);
    assert.ok(sim.config.scenarios.length >= 5, `${packId} should have at least 5 scenarios`);
    const ids = new Set(sim.config.scenarios.map(sc => sc.id));
    for (const id of ['bus_tour', 'bus_load', 'bc_takeover', 'no_response']) {
      assert.ok([...ids].some(scenarioId => scenarioId.endsWith(id)), `${packId} is missing the ${id} scenario`);
    }
  }
});

test('bus-load spare-time expect fails when no dump was actually sent', () => {
  for (const [packId, variantId] of [['typhoon', 'tranche3a'], ['uh60', 'uh60m']]) {
    const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack(packId), variantId);
    const step = sim.config.scenarios.find(sc => sc.id.endsWith('bus_load')).steps[0];
    sim.queueAperiodic = () => true;   // the action runs, but nothing is queued
    step.action(sim, {});
    for (let i = 0; i < 100; i++) sim.tick(0.02);
    assert.equal(step.expect(sim), false, `${packId} spare-time expect must need the dump to raise the peak load`);
  }
});

test('waitFor blocks until the condition holds', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const sc = { id: 't', steps: [{ title: 'cut', text: '', action: (s) => s.toggleFault('cut_1553_a', true), waitFor: (s) => s.log.some(e => e.isFailover) }] };
  const [r] = runScenarioHeadless(sim, sc);
  assert.equal(r.waited, true); assert.ok(r.waitedSec > 0);
});

test('waited is false when waitFor already holds or is absent; expectOk is null without expect', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const sc = { id: 't', steps: [
    { title: 'a', text: '' },
    { title: 'b', text: '', waitFor: () => true, expect: () => true },
    { title: 'c', text: '', expect: () => false },
  ] };
  const [a, b, c] = runScenarioHeadless(sim, sc);
  assert.deepEqual([a.step, a.waited, a.waitedSec, a.expectOk], [0, false, 0, null]);
  assert.deepEqual([b.waited, b.waitedSec, b.expectOk], [false, 0, true]);
  assert.equal(c.expectOk, false);
});

test('a waitFor that never holds returns waited with waitedSec = maxSimSec', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const [r] = runScenarioHeadless(sim, { id: 't', steps: [{ title: 'x', text: '', waitFor: () => false }] }, { maxSimSec: 1 });
  assert.equal(r.waited, true); assert.ok(Math.abs(r.waitedSec - 1) < 1e-6);
});

test('select picks the newest matching frame; errorsOnly skips healthy frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  for (let i = 0; i < 100; i++) sim.tick(0.02);
  const busId = sim.log.find(f => !f.isSystem).busId;
  const newest = sim.log.find(f => !f.isSystem && f.busId === busId);
  assert.equal(resolveSelect(sim, { busId }), newest);
  const msgId = sim.log.find(f => !f.isSystem && f.busId !== busId).msgId;
  assert.equal(resolveSelect(sim, { msgId }).msgId, msgId);
  assert.equal(resolveSelect(sim, { busId: 'no_such_bus' }), null);
  assert.equal(resolveSelect(sim, { errorsOnly: true }), null);   // healthy vehicle: nothing to find
  sim.toggleFault('babbler', true);
  for (let i = 0; i < 150; i++) sim.tick(0.02);
  const err = resolveSelect(sim, { errorsOnly: true });
  assert.ok(err && err.isError && !err.isSystem);
});

test('runner applies select to sim.selectedFrame after the wait', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const sc = { id: 't', steps: [{
    title: 'f', text: '', action: (s) => s.toggleFault('cut_1553_a', true),
    waitFor: (s) => s.log.some(e => e.isFailover), select: { msgId: undefined, errorsOnly: false },
    expect: (s) => !!s.selectedFrame,
  }] };
  const [r] = runScenarioHeadless(sim, sc);
  assert.equal(r.expectOk, true);
});

test('stub app: selectVariant reloads the variant on the sim; showTab is a no-op', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('c130j'), 'c130j');
  const sc = { id: 't', steps: [{ title: 'sw', text: '', action: (s, app) => { app.showTab('log'); app.selectVariant('ac130j'); }, expect: (s) => s.config.variant.id === 'ac130j' }] };
  const [r] = runScenarioHeadless(sim, sc);
  assert.equal(r.expectOk, true);
});

summary();
