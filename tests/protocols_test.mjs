// Protocol feature tests: 1553 transfer types, mode codes, status bits, CAN error frames.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import { encode1553, decode1553Status, encodeCanErrorFrame } from '../js/core/bus_protocols.js';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { getVehiclePack } from '../js/vehicles/index.js';

console.log('Running protocol feature tests...\n');

test('1553 RT→RT has two commands, two status words and correct time', () => {
  const f = encode1553({ xfer: 'RT_RT', rt: 4, sa: 2, rt2: 7, sa2: 3, dataWords: [1, 2, 3] });
  assert.equal(f.words.filter(w => w.type === 'CMD').length, 2);
  assert.equal(f.words.filter(w => w.type === 'STS').length, 2);
  assert.equal(f.wireUs, 40 + 8 + 20 + 60 + 8 + 20);
});
test('1553 broadcast mode code 17 sync carries a data word and no status', () => {
  const f = encode1553({ xfer: 'BCAST', rt: 31, mc: 17, dataWords: [0x0042] });
  assert.equal(f.modeName, 'Synchronise (with data word)');
  assert.equal(f.words.some(w => w.type === 'STS'), false);
  assert.equal(f.wireUs, 40);
});
test('1553 mode code timing and transfer-type defaults', () => {
  assert.equal(encode1553({ xfer: 'MODE', rt: 3, mc: 2 }).wireUs, 48);
  assert.equal(encode1553({ xfer: 'MODE', rt: 3, mc: 16, dataWords: [7] }).wireUs, 68);
  assert.equal(encode1553({ rt: 4, tr: 0, sa: 2, dataWords: [1, 2] }).xfer, 'BC_RT');
  assert.equal(encode1553({ rt: 4, tr: 0, sa: 2, dataWords: [1, 2] }).wireUs, 88);
});
test('decode1553Status reads every flag', () => {
  const s = decode1553Status((5 << 11) | 0x400 | 0x100 | 0x8 | 0x1);
  assert.deepEqual([s.rt, s.messageError, s.serviceRequest, s.busy, s.terminalFlag, s.subsystemFlag], [5, true, true, true, true, false]);
});
test('1553 no-response ends with the 14 µs timeout and is not ok', () => {
  const f = encode1553({ xfer: 'RT_BC', rt: 3, sa: 1, dataWords: [1], noResponse: true });
  assert.equal(f.ok, false); assert.equal(f.noResponse, true); assert.equal(f.wireUs, 20 + 14);
});
test('CAN error frames: active flag is dominant, passive is recessive', () => {
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: false }).wireBits.slice(0, 6), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: true }).wireBits.slice(0, 6), [1, 1, 1, 1, 1, 1]);
});
test('CAN-H short logs CAN error frames alongside the corrupted frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_short', true); for (let i = 0; i < 20; i++) sim.tick(0.05);
  assert.ok(sim.log.some(e => e.isCanError && e.decoded.errorType === 'BIT'));
});

summary();
