// Caution/warning panel rules and per-domain MFD pages.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { getVehiclePack, listVehiclePacks } from '../js/vehicles/index.js';
import { computeWarnings } from '../js/core/warnings.js';
import { displayPages } from '../js/ui/display_canvas.js';

console.log('Running warning panel tests...\n');

const run = (sim, n, dt = 0.05) => { for (let i = 0; i < n; i++) sim.tick(dt); };

test('no warnings on a healthy UH-60', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m'); for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.deepEqual(computeWarnings(sim).filter(w => w.level !== 'ADVISORY'), []);
});
test('single Bus A cut is a CAUTION, dual cut adds WARNINGs for lost critical data', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('cut_1553_a', true); for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.ok(computeWarnings(sim).some(w => w.level === 'CAUTION' && /ON BACKUP/.test(w.text)));
  sim.toggleFault('cut_1553_b', true); for (let i = 0; i < 40; i++) sim.tick(0.05);
  const w = computeWarnings(sim);
  assert.ok(w.some(x => x.level === 'WARNING' && /DATA LOST/.test(x.text)));
  assert.equal(w[0].level, 'WARNING');
});
test('displayPages per domain', () => {
  assert.deepEqual(displayPages('civil'), ['CLUSTER', 'ENG', 'BUS']);
  assert.equal(displayPages('air').at(-1), 'BUS');
});

// ── extra coverage beyond the brief's three ────────────────────────────────────
test('displayPages: full lists for air and ground', () => {
  assert.deepEqual(displayPages('air'), ['FLT', 'ENG', 'FUEL', 'NAV', 'SMS', 'BUS']);
  assert.deepEqual(displayPages('ground'), ['DRIVE', 'ENG', 'WPN', 'NAV', 'PWR', 'BUS']);
});
test('every healthy vehicle variant settles with no WARNING or CAUTION (a pack lacking a critical signal is not DATA LOST)', () => {
  for (const p of listVehiclePacks()) {
    for (const v of p.variants) {
      const sim = new BusSimEngine(); sim.loadVehicle(p, v.id);
      run(sim, 30);
      const bad = computeWarnings(sim).filter(w => w.level !== 'ADVISORY');
      assert.deepEqual(bad, [], `${p.id}/${v.id}: ${bad.map(w => w.text).join(', ')}`);
    }
  }
});
test('dual cut: bus FAILED and DATA LOST carry the bus and signal as source; non-critical stale is a CAUTION', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('cut_1553_a', true); sim.toggleFault('cut_1553_b', true); run(sim, 40);
  const w = computeWarnings(sim);
  const flt = sim.busState.get('b1553_flt');
  assert.ok(w.some(x => x.level === 'WARNING' && x.text === `${flt.name} FAILED` && x.source === 'b1553_flt'));
  assert.ok(w.some(x => x.level === 'WARNING' && x.text === 'Engine Torque DATA LOST' && x.source === 'torque'));
  assert.ok(w.some(x => x.level === 'CAUTION' && x.text === 'Fuel Quantity STALE' && x.source === 'fuel'));
  assert.ok(!w.some(x => /ON BACKUP/.test(x.text)), 'dual loss is not "on backup"');
  const rank = { WARNING: 0, CAUTION: 1, ADVISORY: 2 };
  for (let i = 1; i < w.length; i++) assert.ok(rank[w[i - 1].level] <= rank[w[i].level], 'sorted WARNING first');
});
test('pack.criticalSignals overrides the default list', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.config.pack = { ...sim.config.pack, criticalSignals: ['fuel'] };
  sim.toggleFault('cut_1553_a', true); sim.toggleFault('cut_1553_b', true); run(sim, 40);
  const w = computeWarnings(sim);
  assert.ok(w.some(x => x.level === 'WARNING' && x.text === 'Fuel Quantity DATA LOST'));
  assert.ok(w.some(x => x.level === 'CAUTION' && x.text === 'Engine Torque STALE'));
});
test('CAN BUS-OFF is a bus FAILED warning', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_short', true); run(sim, 60);
  const can = [...sim.busState.values()].find(b => b.canMode === 'BUS-OFF');
  assert.ok(can, 'a CAN bus reached BUS-OFF');
  assert.ok(computeWarnings(sim).some(x => x.level === 'WARNING' && x.text === `${can.name} FAILED`));
});
test('AS5643: one loop cut is ON BACKUP, a split loop is FAILED', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('f35'));
  const loop = [...sim.busState.values()].find(b => b.protocol === 'AS5643');
  sim.toggleFault('as5643_cut1', true); run(sim, 4);
  assert.ok(computeWarnings(sim).some(x => x.level === 'CAUTION' && x.text === `${loop.name} ON BACKUP`));
  sim.toggleFault('as5643_cut2', true); run(sim, 4);
  const w = computeWarnings(sim);
  assert.ok(w.some(x => x.level === 'WARNING' && x.text === `${loop.name} FAILED`));
  assert.ok(!w.some(x => x.text === `${loop.name} ON BACKUP`));
});
test('BC takeover by the backup is a BACKUP BC caution', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.config.buses.find(b => b.backupBc);
  sim.toggleFault(`bc_fail:${bus.id}`, true); run(sim, 6, 0.02);
  assert.equal(sim.busState.get(bus.id).activeBc, bus.backupBc);
  assert.ok(computeWarnings(sim).some(x => x.level === 'CAUTION' && x.text === `${bus.name} BACKUP BC` && x.source === bus.id));
});
test('BC silence raises a WARNING until the backup controller takes over', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.busState.get('b1553_flt');
  sim.toggleFault('bc_fail:b1553_flt', true);
  assert.ok(computeWarnings(sim).some(x => x.level === 'WARNING' && x.text === `${bus.name} BC SILENT`));
  assert.ok(!computeWarnings(sim).some(x => x.level === 'CAUTION' && x.text === `${bus.name} BACKUP BC`));
  run(sim, 6, 0.02);
  const warnings = computeWarnings(sim);
  assert.ok(!warnings.some(x => x.text === `${bus.name} BC SILENT`));
  assert.ok(warnings.some(x => x.level === 'CAUTION' && x.text === `${bus.name} BACKUP BC`));
});
test('generator failure with the APU off is a LOAD SHED caution', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('gen_fail', true); run(sim, 4);
  assert.ok(computeWarnings(sim).some(x => x.level === 'CAUTION' && x.text === 'LOAD SHED'));
});
test('FRAME OVERRUN advisory shows while overruns grew in the last second, then clears', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  run(sim, 4);
  assert.ok(!computeWarnings(sim).some(x => /FRAME OVERRUN/.test(x.text)));
  const bus = sim.config.buses.find(b => b.protocol === '1553B');
  const m = sim.config.messages.find(x => x.bus === bus.id);
  sim.queueAperiodic(bus.id, m.id, { policy: 'immediate', count: 400 });
  sim.tick(0.05);
  assert.ok(sim.getBusTiming(bus.id).overruns >= 1);
  assert.ok(computeWarnings(sim).some(x => x.level === 'ADVISORY' && x.text === `${bus.name} FRAME OVERRUN` && x.source === bus.id));
  // let the burst drain, then run well over a second with no new overruns
  let n = sim.getBusTiming(bus.id).overruns;
  for (let i = 0; i < 200; i++) { run(sim, 5); computeWarnings(sim); const k = sim.getBusTiming(bus.id).overruns; if (k === n) break; n = k; }
  run(sim, 25); computeWarnings(sim);
  assert.equal(sim.getBusTiming(bus.id).overruns, n, 'overruns stopped growing');
  assert.ok(!computeWarnings(sim).some(x => /FRAME OVERRUN/.test(x.text)));
});
test('overrun tracking resets when the vehicle reloads', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.protocol === '1553B');
  sim.queueAperiodic(bus.id, sim.config.messages.find(x => x.bus === bus.id).id, { policy: 'immediate', count: 400 });
  sim.tick(0.05); computeWarnings(sim);
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m'); run(sim, 4);
  assert.ok(!computeWarnings(sim).some(x => /FRAME OVERRUN/.test(x.text)));
});

test('opening the panel late does not raise a false FRAME OVERRUN advisory for old overruns', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.protocol === '1553B');
  const m = sim.config.messages.find(x => x.bus === bus.id);
  run(sim, 2);
  sim.queueAperiodic(bus.id, m.id, { policy: 'immediate', count: 400 });
  let n = -1;
  for (let i = 0; i < 200; i++) { run(sim, 5); const k = sim.getBusTiming(bus.id).overruns; if (k === n) break; n = k; }
  run(sim, 30);
  assert.ok(sim.getBusTiming(bus.id).overruns >= 1);
  assert.ok(!computeWarnings(sim).some(x => /FRAME OVERRUN/.test(x.text)), 'first look sees no new overruns');
  sim.queueAperiodic(bus.id, m.id, { policy: 'immediate', count: 400 });
  sim.tick(0.05);
  assert.ok(computeWarnings(sim).some(x => x.text === `${bus.name} FRAME OVERRUN`), 'a fresh overrun still shows');
});

summary();
