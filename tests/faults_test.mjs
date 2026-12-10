// Parametrised fault toolkit: generated per-bus / per-node faults, BC takeover, no-response, stub,
// terminator, noise, gateway failure and legacy-id mapping.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { buildFaultCatalog } from '../js/core/fault_catalog.js';
import { computeWarnings } from '../js/core/warnings.js';
import { getVehiclePack } from '../js/vehicles/index.js';

console.log('Running fault toolkit tests...\n');

// Run the sim and gather every new log entry (the log itself only keeps the newest MAX_LOG).
function runAndCollect(sim, ticks, dt = 0.05) {
  const got = [];
  let mark = sim.frameSeq;
  for (let i = 0; i < ticks; i++) {
    sim.tick(dt);
    got.push(...sim.log.filter(e => e.seq > mark).reverse());
    mark = sim.frameSeq;
  }
  return got;
}

test('catalog generates per-bus and per-node faults only where the protocol allows', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const ids = sim.config.faults.map(f => f.id);
  const b1553 = sim.config.buses.find(b => b.protocol === '1553B').id;
  const b429 = sim.config.buses.find(b => b.protocol === 'ARINC429').id;
  assert.ok(ids.includes(`cut_a:${b1553}`) && ids.includes(`bc_fail:${b1553}`));
  assert.ok(ids.includes(`noise:${b429}`) && !ids.includes(`cut_a:${b429}`));
});
test('BC failure: bus silent, then backup BC takes over after 3 minor frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.config.buses.find(b => b.backupBc);
  sim.toggleFault(`bc_fail:${bus.id}`, true);
  sim.tick(0.02);
  assert.ok(sim.log.some(e => e.isSystem && /BC FAILED/.test(e.summary)));
  for (let i = 0; i < 4; i++) sim.tick(0.02);
  assert.equal(sim.busState.get(bus.id).activeBc, bus.backupBc);
  assert.ok(sim.log.some(e => e.isSystem && /BACKUP BC/.test(e.summary)));
});
test('RT no-response: retry on Bus B logged, its signals go STALE', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const rt = sim.config.nodes.find(n => n.rt !== undefined && !n.isController && n.primaryBus && sim.config.buses.find(b => b.id === n.primaryBus).protocol === '1553B');
  sim.toggleFault(`no_resp:${rt.id}`, true);
  for (let i = 0; i < 40; i++) sim.tick(0.05);
  assert.ok(sim.log.some(e => e.isSystem && /RETRY on Bus B/.test(e.summary)));
  assert.ok(sim.log.some(e => e.decoded?.noResponse));
});
test('stub open drops one LRU while the rest of the bus keeps running', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const rt = sim.config.nodes.find(n => n.rt !== undefined && !n.isController);
  sim.toggleFault(`stub:${rt.id}`, true);
  const before = sim.busState.get(rt.primaryBus).txCount;
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  assert.ok(sim.busState.get(rt.primaryBus).txCount > before);
  assert.ok(!sim.log.slice(0, 50).some(e => e.ok && e.src === rt.id));
});
test('fault for a bus or node this variant lacks is a no-op (Review Focus 5)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.equal(sim.toggleFault('cut_a:no_such_bus', true), false);
  assert.equal(sim.toggleFault('no_resp:no_such_node', true), false);
  assert.equal(sim.activeFaults.size, 0);
});
test('gateway_fail stops forwarded copies but not the source bus', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('ranger'));
  const gw = sim.config.messages.find(m => m.gatewayForward).gatewayForward.viaNode;
  sim.toggleFault(`gateway_fail:${gw}`, true);
  const mark = sim.frameSeq; for (let i = 0; i < 20; i++) sim.tick(0.05);
  const fresh = sim.log.filter(e => e.seq > mark && !e.isSystem);
  assert.ok(fresh.some(e => !e.isGateway && e.ok)); assert.ok(!fresh.some(e => e.isGateway));
});
test('legacy cut_1553_a affects every 1553B bus, not just the first', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('abrams'));
  sim.toggleFault('cut_1553_a', true);
  for (const bs of sim.busState.values()) if (bs.protocol === '1553B') assert.equal(bs.channelAOk, false);
});

// ── extra coverage beyond the brief's seven ────────────────────────────────────
test('catalog: pack faults first under Vehicle, then bus groups, then Nodes', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const f = sim.config.faults;
  const nPack = sim.config.pack.faults.length;
  assert.deepEqual(f.slice(0, nPack).map(x => x.id), sim.config.pack.faults.map(x => x.id));
  assert.ok(f.slice(0, nPack).every(x => x.group === 'Vehicle'));
  const groups = [...new Set(f.map(x => x.group))];
  assert.equal(groups[0], 'Vehicle'); assert.equal(groups[groups.length - 1], 'Nodes');
  const ids = f.map(x => x.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const x of f) for (const k of ['id', 'label', 'cat', 'group', 'effect']) assert.ok(x[k], `${x.id} has ${k}`);
  // gateway node gets a gateway_fail entry, CAN-only kinds never appear on a 1553/429 pack
  assert.ok(ids.includes('gateway_fail:mc'));
  assert.ok(!ids.some(id => id.startsWith('can_short:')));
  // catalog is a pure function of the config
  assert.deepEqual(buildFaultCatalog(sim.config).map(x => x.id), ids);
});
test('term:<bus> gives a parity error on exactly 1 in 4 1553 transactions', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('term:b1553_flt', true);
  const run = runAndCollect(sim, 40).filter(e => !e.isSystem && e.busId === 'b1553_flt');
  assert.ok(run.length >= 40, `${run.length} transactions`);
  run.forEach((e, i) => assert.equal(!e.ok, i % 4 === 3, `frame ${i}`));
  assert.ok(run.filter(e => !e.ok).every(e => e.decoded.parityOk === false));
});
test('noise:<bus> on ARINC 429 gives parity errors on 1 in 10 words', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('noise:a429_nav', true);
  const arr = runAndCollect(sim, 200, 0.08).filter(e => !e.isSystem && e.busId === 'a429_nav');
  assert.ok(arr.length >= 50, `${arr.length} words`);
  const bad = arr.filter(e => !e.ok);
  assert.ok(bad.length > 0 && bad.every(e => e.decoded.parityOk === false));
  assert.equal(bad.length, Math.floor(arr.length / 10), `${bad.length}/${arr.length}`);
});
test('can_term frame counter restarts when the fault is cleared and re-applied', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_term', true); sim.tick(0.0005);
  sim.toggleFault('can_term', false);
  for (const bs of sim.busState.values()) assert.ok(!bs.termFrames, `${bs.id} termFrames reset`);
  sim.toggleFault('can_term', true); sim.tick(0.05);
  sim.repairAllFaults();
  for (const bs of sim.busState.values()) assert.ok(!bs.termFrames, `${bs.id} termFrames reset on repair`);
});
test('R10: legacy can_short / can_term hit only the first CAN bus; per-bus ids only their own', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('ranger'));
  sim.toggleFault('can_short', true);
  for (const bs of sim.busState.values()) if (bs.protocol === 'CAN11') assert.equal(bs.shortCanH, bs.id === 'hscan1', bs.id);
  for (let i = 0; i < 40; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('hscan1').canMode, 'BUS-OFF');
  assert.equal(sim.busState.get('mscan').canMode, 'ERROR-ACTIVE');
  sim.repairAllFaults();
  sim.toggleFault('can_term', true);
  for (const bs of sim.busState.values()) assert.equal(bs.termAOk, bs.id !== 'hscan1', bs.id);
  sim.repairAllFaults();
  sim.toggleFault('can_short:hscan2', true);
  for (const bs of sim.busState.values()) assert.equal(bs.shortCanH, bs.id === 'hscan2', bs.id);
});
test('stub open on the bus BC silences the bus, then the backup BC takes over', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.busState.get('b1553_flt');
  sim.toggleFault(`stub:${bus.bcNode}`, true);
  assert.ok(sim.log.some(e => e.isSystem && /BC FAILED/.test(e.summary)));
  const before = bus.txCount, mark = sim.frameSeq;
  sim.tick(0.03);
  assert.equal(bus.txCount, before, 'no RT talks without a BC');
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, 'afcs');
  assert.ok(bus.txCount > before);
  const fresh = sim.log.filter(e => e.seq > mark && e.busId === 'b1553_flt');
  assert.ok(fresh.some(e => e.ok), 'other RTs run under the backup BC');
  assert.ok(!fresh.some(e => e.ok && e.src === bus.bcNode), 'stubbed MC data never arrives');
  sim.toggleFault(`stub:${bus.bcNode}`, false);
  assert.equal(bus.activeBc, bus.bcNode);
});
test('backup BC liveness: losing it silences the bus, regaining it takes control again', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.busState.get(sim.config.buses.find(b => b.backupBc).id);
  sim.toggleFault(`bc_fail:${bus.id}`, true);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, bus.backupBc);
  sim.toggleFault(`power_off:${bus.backupBc}`, true);
  assert.equal(bus.activeBc, null);
  assert.ok(sim.log.some(e => e.isSystem && /BACKUP BC .* lost/.test(e.summary)));
  const silent = bus.txCount;
  for (let i = 0; i < 6; i++) sim.tick(0.05);
  assert.equal(bus.txCount, silent);
  sim.toggleFault(`power_off:${bus.backupBc}`, false);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, bus.backupBc);
  assert.ok(bus.txCount > silent);
});
test('combinations: cut A + cut B, clear B → Bus B active with A still cut; repairAll restores the BC', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.busState.get('b1553_flt');
  sim.toggleFault('cut_a:b1553_flt', true); sim.toggleFault('cut_b:b1553_flt', true);
  assert.equal(bus.channelAOk || bus.channelBOk, false);
  sim.toggleFault('cut_b:b1553_flt', false);
  assert.equal(bus.channelAOk, false); assert.equal(bus.channelBOk, true); assert.equal(bus.activeChannel, 'B');
  sim.tick(0.05);
  assert.ok(sim.log.some(e => e.busId === 'b1553_flt' && e.ok && e.busChannel === 'B'));
  sim.toggleFault('bc_fail:b1553_flt', true);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, 'afcs');
  sim.repairAllFaults();
  assert.equal(bus.activeBc, bus.bcNode); assert.equal(bus.bcFail, null);
  assert.equal(bus.activeChannel, 'A');
});
test('BC failure without a backup leaves the bus silent', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.config.buses.find(b => b.backupBc);
  sim.toggleFault(`power_off:${bus.backupBc}`, true);
  sim.toggleFault(`bc_fail:${bus.id}`, true);
  const before = sim.busState.get(bus.id).txCount;
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.equal(sim.busState.get(bus.id).txCount, before);
  assert.ok(!sim.log.some(e => e.isSystem && /BACKUP BC/.test(e.summary)));
  sim.toggleFault(`bc_fail:${bus.id}`, false);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  assert.ok(sim.busState.get(bus.id).txCount > before, 'clearing the fault restores the schedule');
});
test('BC takeover resumes scheduled traffic on the bus', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.backupBc);
  assert.equal(bus.id, 'b1553_flt');
  sim.toggleFault(`bc_fail:${bus.id}`, true);
  const t0 = sim.simTime, before = sim.busState.get(bus.id).txCount;
  sim.tick(0.03);
  assert.equal(sim.busState.get(bus.id).txCount, before, 'silent during the first missed frames');
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.ok(sim.busState.get(bus.id).txCount > before);
  const firstAfter = sim.log.filter(e => !e.isSystem && e.busId === bus.id && e.ts >= t0).map(e => e.ts).sort((a, b) => a - b)[0];
  assert.ok(firstAfter - t0 >= 3 * 0.0125 - 1e-9, `first transaction ${(firstAfter - t0) * 1e3} ms after the failure`);
});
test('R9: gateway-forwarded copies count towards the target bus load and timeline', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('ranger'));
  const target = sim.config.messages.find(m => m.gatewayForward).gatewayForward.toBus;
  for (let i = 0; i < 6; i++) sim.tick(0.05);
  const t = sim.getBusTiming(target);
  assert.ok(t.lastLoadPct > 0 || t.peakLoadPct > 0, `load ${t.lastLoadPct}/${t.peakLoadPct}`);
  const gwCount = sim.log.filter(e => e.isGateway && e.busId === target).length;
  const seqs = sim.log.filter(e => e.isGateway && e.busId === target).map(e => e.msgId + e.ts);
  assert.equal(new Set(seqs).size, gwCount, 'no forwarded copy is transmitted twice');
});

// ── final review: BC power loss / load shedding, legacy ids on vehicles without the protocol ──
test('UH-60 power_off:mc silences the flight bus, AFCS takes over, power back returns control to MC', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.busState.get('b1553_flt');
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  const t0 = sim.simTime, mark = sim.frameSeq;
  sim.toggleFault('power_off:mc', true);
  assert.ok(bus.bcFail, 'BC failure started');
  assert.equal(bus.activeBc, null);
  assert.ok(sim.log.some(e => e.isSystem && /BC FAILED.*powered off/.test(e.summary)), 'log names the reason');
  const before = bus.txCount;
  sim.tick(0.03);
  assert.equal(bus.txCount, before, 'bus silent while no BC is in control');
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, 'afcs');
  assert.ok(bus.txCount > before);
  const fresh = sim.log.filter(e => e.seq > mark && !e.isSystem && e.busId === 'b1553_flt');
  const first = fresh.map(e => e.ts).sort((a, b) => a - b)[0];
  assert.ok(first - t0 >= 3 * 0.0125 - 1e-9, `first transaction ${(first - t0) * 1e3} ms after power loss`);
  assert.ok(!fresh.some(e => e.ok && e.src === 'mc'), 'no ok frames sourced by the powered-off MC');
  sim.toggleFault('power_off:mc', false);
  assert.equal(bus.activeBc, 'mc'); assert.equal(bus.bcFail, null);
});
test('Typhoon power_off:fcc: FCS bus silent, then backup BC takes over; restoring power returns control', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.busState.get('b1553_fcs');
  sim.toggleFault('power_off:fcc', true);
  assert.ok(bus.bcFail && !bus.bcFail.tookOver);
  const before = bus.txCount;
  sim.tick(0.03);
  assert.equal(bus.txCount, before);
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.equal(bus.activeBc, bus.backupBc);
  assert.ok(bus.txCount > before);
  sim.toggleFault('power_off:fcc', false);
  assert.equal(bus.activeBc, 'fcc'); assert.equal(bus.bcFail, null);
});
test('Typhoon gen_fail sheds the Attack Computer: EFAbus BC fails, no backup, bus stays silent until the APU restores it', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.busState.get('efa_atk');
  assert.equal(bus.bcNode, 'ac'); assert.ok(!bus.backupBc);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  sim.toggleFault('gen_fail', true);
  assert.ok(bus.bcFail, 'shedding the BC starts a BC failure');
  assert.ok(sim.log.some(e => e.isSystem && /BC FAILED.*shed/.test(e.summary)), 'log says shed');
  const before = bus.txCount;
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  assert.equal(bus.txCount, before, 'bus stays silent');
  assert.equal(bus.activeBc, null);
  assert.ok(computeWarnings(sim).some(w => w.level === 'WARNING' && w.text === `${bus.name} BC SILENT`), 'C/W panel shows BC SILENT');
  sim.setControl('apuOn', true);
  for (let i = 0; i < 6; i++) sim.tick(0.05);
  assert.equal(bus.bcFail, null, 'APU un-sheds the BC');
  assert.equal(bus.activeBc, 'ac');
  assert.ok(bus.txCount > before);
});
test('legacy fault id on a vehicle without that protocol is a no-op', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('ranger'));
  assert.equal(sim.toggleFault('cut_1553_a', true), false);
  assert.equal(sim.toggleFault('fiber_cut', true), false);
  assert.equal(sim.activeFaults.size, 0, 'HUD fault count stays 0');
  assert.equal(sim.toggleFault('can_short', true), true, 'its own protocol still works');
  assert.equal(sim.toggleFault('gen_fail', true), true);
  assert.equal(sim.toggleFault('babbler', true), true);
  assert.equal(sim.toggleFault('gwm_fail', true), true);
});

summary();
