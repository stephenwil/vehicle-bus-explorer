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

summary();
