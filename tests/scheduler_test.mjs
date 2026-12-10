// Bus scheduler tests: exact µs timing for bc_frame, can_arb, tdma, plus engine integration.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import { TIMING, createBusScheduler, quantisePeriodMinors } from '../js/core/bus_scheduler.js';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { getVehiclePack } from '../js/vehicles/index.js';

console.log('Running bus scheduler tests...\n');

test('quantisePeriodMinors snaps to 12.5 ms × 2^k', () => {
  assert.deepEqual([12.5, 25, 50, 90, 100, 150, 200, 1000].map(quantisePeriodMinors), [1, 2, 4, 8, 8, 8, 16, 64]);
});
test('bc_frame places each periodic message once per period, phase-balanced', () => {
  const msgs = [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 25 }, { id: 'c', periodMs: 25 }, { id: 'd', periodMs: 100 }];
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, msgs, { wireUs: () => 100 });
  const out = s.collect(0, 0.1); // one major frame
  const count = (id) => out.filter(o => o.msg.id === id).length;
  assert.deepEqual(['a', 'b', 'c', 'd'].map(count), [8, 4, 4, 1]);
  // b and c share a rate but land in different minor frames
  const minorOf = (id) => out.filter(o => o.msg.id === id).map(o => Math.floor(o.tsSec / 0.0125) % 2)[0];
  assert.notEqual(minorOf('b'), minorOf('c'));
});
test('bc_frame transactions inside a minor frame are separated by wireUs + IMG_US', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 12.5 }], { wireUs: () => 100 });
  const [a, b] = s.collect(0, 0.0125);
  assert.equal(Math.round((b.tsSec - a.tsSec) * 1e6), 100 + TIMING.IMG_US);
});
test('can_arb: simultaneous frames go out lowest-ID first and later ones carry queueing latency', () => {
  const msgs = [{ id: 'hi', periodMs: 10, canId: 0x300 }, { id: 'lo', periodMs: 10, canId: 0x100 }];
  const s = createBusScheduler({ id: 'c', protocol: 'CAN11' }, msgs, { wireUs: () => 230 });
  const out = s.collect(0, 0.01);
  assert.deepEqual(out.map(o => o.msg.id), ['lo', 'hi']);
  assert.equal(out[1].latencyUs, 230);
});
test('closed-frame transaction records carry msgId and absolute tsSec (timeline click-through)', () => {
  const s = createBusScheduler({ id: 'c', protocol: 'CAN11' }, [{ id: 'm', periodMs: 10, canId: 0x100 }], { wireUs: () => 230 });
  const out = s.collect(0, 0.025);
  const tx = s.stats().current[0];
  assert.equal(tx.msgId, 'm');
  assert.ok(out.some(o => o.tsSec === tx.tsSec), 'tx.tsSec matches a collected send time');
});
test('tdma: AS5643 messages repeat at fixed offsets each 10 ms STOF frame', () => {
  const s = createBusScheduler({ id: 'v', protocol: 'AS5643' }, [{ id: 'm1', periodMs: 10 }, { id: 'm2', periodMs: 10 }], { wireUs: () => 50 });
  const out = s.collect(0, 0.02);
  const offs = out.map(o => Math.round((o.tsSec * 1e6) % TIMING.TDMA_FRAME_US));
  assert.deepEqual(offs.slice(0, 2), offs.slice(2, 4));
});
test('tick size does not change what is sent (Review Focus 1)', () => {
  const mk = () => createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 50 }], { wireUs: () => 120 });
  const big = mk().collect(0, 0.08);
  const s = mk(); const small = [];
  for (let i = 0; i < 80; i++) small.push(...s.collect(i * 0.001, (i + 1) * 0.001));
  assert.deepEqual(small.map(o => [o.msg.id, o.tsSec.toFixed(7)]), big.map(o => [o.msg.id, o.tsSec.toFixed(7)]));
});
test('engine: UH-60 1553 log timestamps sit on the 12.5 ms minor-frame grid plus offsets', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.tick(0.05);
  const inFrame = sim.log.filter(f => f.protocol === '1553B').map(f => Math.round(f.ts * 1e6) % TIMING.MINOR_US);
  assert.ok(inFrame.length > 0);
  assert.ok(inFrame.includes(0), 'first transaction of a minor frame starts exactly on the grid');
  const e = sim.log.find(f => f.protocol === '1553B');
  assert.ok(sim.busState.get(e.busId).scheduler.stats().frameIdx > 0);
});

test('spare-time aperiodic burst spreads over frames without overrun', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 300 });
  s.enqueue({ id: 'dump' }, { policy: 'spare', count: 60 });
  s.collect(0, 0.2);
  assert.equal(s.stats().overruns, 0);
  assert.ok(s.stats().peakLoadPct > 80);
});
test('immediate burst overruns the minor frame and delays the next one', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 700 });
  s.enqueue({ id: 'dump' }, { policy: 'immediate', count: 20 });
  const out = s.collect(0, 0.05);
  assert.ok(s.stats().overruns >= 1);
  const p = out.filter(o => o.msg.id === 'p').map(o => o.tsSec);
  assert.ok(p[1] - p[0] > 0.0125);
});
test('overrun carry-over: next frame starts used - 12500 us late, then the grid returns', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 700 });
  s.enqueue({ id: 'dump' }, { policy: 'immediate', count: 20 });
  const out = s.collect(0, 0.06);
  const us = out.filter(o => o.msg.id === 'p').map(o => Math.round(o.tsSec * 1e6));
  const used = 20 * 710 + 710;                    // burst + p (wire 700 + IMG 10) in frame 1
  assert.equal(us[0], 0);
  assert.equal(us[1], 12500 + 20 * 710);          // p follows the burst in frame 1
  assert.equal(us[2], 12500 + used);              // frame 2 starts used - 12500 late (start(2) - 25000 = used - 12500)
  assert.equal(us[3], 37500);                     // back on the grid once it fits
});
test('sustained overload keeps advancing and counting (Review Focus 4)', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 900 });
  for (let i = 0; i < 40; i++) { s.enqueue({ id: 'd' }, { policy: 'immediate', count: 15 }); s.collect(i * 0.0125, (i + 1) * 0.0125); }
  assert.ok(s.stats().overruns >= 30);
  assert.ok(s.stats().frameIdx >= 30);
});
test('bus with every source off reports 0% load and no NaN (Review Focus 3)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.protocol === 'ARINC429');
  for (const n of sim.config.nodes) sim.toggleFault(`power_off:${n.id}`, true);
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  const t = sim.getBusTiming(bus.id);
  assert.equal(t.lastLoadPct, 0); assert.ok(!Number.isNaN(t.peakLoadPct));
});
test('switching vehicle resets schedulers, queues and faults (Review Focus 2)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const b = sim.config.buses[0].id;
  sim.queueAperiodic(b, sim.config.messages.find(m => m.bus === b).id, { policy: 'immediate', count: 50 });
  sim.queueAperiodic(b, sim.config.messages.find(m => m.bus === b).id, { policy: 'spare', count: 5000 });
  sim.tick(0.05);
  assert.ok(sim.getBusTiming(b).spareQueued > 0);
  const old = [...sim.busState.values()].map(x => x.scheduler);
  sim.toggleFault('cut_1553_a', true);
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.ok([...sim.busState.values()].every(x => !old.includes(x.scheduler)));
  assert.equal(sim.activeFaults.size, 0);
  for (const id of sim.busState.keys()) { const t = sim.getBusTiming(id); assert.equal(t.overruns, 0); assert.equal(t.spareQueued, 0); }
});
test('immediate enqueue after a look-ahead still lands in the next unstarted frame', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 100 });
  s.collect(0, 0.01);
  s.nextDueSec(0.01);   // builds ahead internally
  s.enqueue({ id: 'now' }, { policy: 'immediate' });
  const out = s.collect(0.01, 0.025);
  assert.deepEqual(out.map(o => o.msg.id), ['now', 'p']);
});
test('sources that cannot send add no load and are dropped from the queue', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 300, canSend: (m) => m.id !== 'p' });
  s.enqueue({ id: 'q' }, { policy: 'spare', count: 2 });
  const out = s.collect(0, 0.0125 * 3);
  assert.ok(out.every(o => o.msg.id === 'q'));
  assert.equal(s.stats().loadHistory.at(-1), 0);
});
test('engine logs a frame overrun to the system log', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.protocol === '1553B');
  const m = sim.config.messages.find(x => x.bus === bus.id);
  sim.queueAperiodic(bus.id, m.id, { policy: 'immediate', count: 400 });
  sim.tick(0.05);
  assert.ok(sim.getBusTiming(bus.id).overruns >= 1);
  assert.ok(sim.getBusTiming(bus.id).lastOverrun.current.some(tx => tx.startUs > sim.getBusTiming(bus.id).frameUs));
  assert.ok(sim.log.some(f => f.isSystem && /^FRAME OVERRUN: minor frame \d of major frame \d+ needed \d+ µs, but a minor frame is only 12,500 µs\.$/.test(f.summary || '')), 'overrun line in system log');
  assert.equal(sim.getBusTiming('nope'), null);
});
test('stepOneFrame advances to just past the next due time and logs a new frame', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const due = Math.min(...[...sim.busState.values()].map(b => b.scheduler.nextDueSec(sim.simTime)));
  const t0 = sim.simTime, n0 = sim.log.length;
  sim.stepOneFrame();
  assert.ok(sim.simTime > due && sim.simTime - due < 0.01, `simTime ${sim.simTime} vs due ${due}`);
  assert.ok(sim.simTime > t0);
  assert.ok(sim.log.length > n0);
});

test('event messages never run periodically on can_arb, tdma or periodic schedulers (only when enqueued)', () => {
  const msgs = [{ id: 'p', periodMs: 10, canId: 0x100 }, { id: 'ev', periodMs: 10, canId: 0x080, isEvent: true }];
  for (const protocol of ['CAN11', 'AS5643', 'ARINC429']) {
    const s = createBusScheduler({ id: 'x', protocol }, msgs, { wireUs: () => 200 });
    const out = s.collect(0, 0.1);
    assert.ok(out.some(o => o.msg.id === 'p'), `${protocol}: periodic message runs`);
    assert.ok(!out.some(o => o.msg.id === 'ev'), `${protocol}: event message stays quiet`);
    s.enqueue(msgs[1], { policy: 'immediate', count: 1 });
    assert.ok(s.collect(0.1, 0.2).some(o => o.msg.id === 'ev'), `${protocol}: enqueued copy goes out`);
  }
});

summary();
