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
test('1553 RT-to-RT fails when its destination terminal does not answer', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('no_resp:fadec', true);
  for (let i = 0; i < 4; i++) sim.tick(0.05);
  const frame = sim.log.find(e => e.msgId === 'uh60_afcs_fadec' && !e.isRetry);
  assert.ok(frame);
  assert.equal(frame.ok, false);
  assert.equal(frame.decoded.noResponse, true);
  assert.match(frame.errReason, /No response from T700 FADEC/);
});
test('1553 RT-to-BC read only needs its transmitting RT: a silent listener does not fail it', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('no_resp:afcs', true);   // AFCS listens to uh60_fadec but never has to answer it
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  const reads = sim.log.filter(e => e.msgId === 'uh60_fadec');
  assert.ok(reads.length > 0);
  assert.ok(reads.every(e => e.ok && !e.decoded.noResponse && !e.isRetry), 'FADEC reads stay ok');
  assert.equal(sim.getSignal('torque').status, 'OK');
  // the AFCS command (BC_RT to the AFCS) and the AFCS → FADEC RT-to-RT (AFCS transmits) do time out
  assert.ok(sim.log.some(e => e.msgId === 'uh60_afcs' && e.decoded?.noResponse));
  assert.ok(sim.log.some(e => e.msgId === 'uh60_afcs_fadec' && e.decoded?.noResponse));
});
test('1553 no-response: a stubbed listener does not fail an RT-to-BC read either', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('stub:afcs', true);
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  const reads = sim.log.filter(e => e.msgId === 'uh60_fadec');
  assert.ok(reads.length > 0 && reads.every(e => e.ok));
});
test('CAN error frames: active flag is dominant, passive is recessive', () => {
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: false }).wireBits.slice(0, 6), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: true }).wireBits.slice(0, 6), [1, 1, 1, 1, 1, 1]);
});
test('CAN-H short logs CAN error frames alongside the corrupted frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_short', true);
  let errorFrameInTimeline = false;
  for (let i = 0; i < 20; i++) {
    sim.tick(0.05);
    errorFrameInTimeline ||= sim.busState.get('can_j1939').scheduler.stats().current.some(tx => tx.msgId.endsWith('_ERR'));
  }
  assert.ok(sim.log.some(e => e.isCanError && e.decoded.errorType === 'BIT'));
  assert.ok(errorFrameInTimeline, 'error-frame duration is included in the live bus timeline');
});
test('1553 word order per transfer type', () => {
  const t = f => f.words.map(w => w.type).join(',');
  assert.equal(t(encode1553({ xfer: 'BC_RT', rt: 4, sa: 2, dataWords: [1, 2] })), 'CMD,DATA,DATA,STS');
  assert.equal(t(encode1553({ xfer: 'RT_BC', rt: 4, sa: 2, dataWords: [1, 2] })), 'CMD,STS,DATA,DATA');
  assert.equal(t(encode1553({ xfer: 'RT_RT', rt: 4, sa: 2, rt2: 7, sa2: 3, dataWords: [1, 2] })), 'CMD,CMD,STS,DATA,DATA,STS');
});
test('1553 mode-code command words: T/R, SA, WC and RT', () => {
  const b = encode1553({ xfer: 'BCAST', mc: 1 }).cmdWord;
  assert.equal(b >> 11, 31); assert.equal((b >> 10) & 1, 1); assert.ok([0, 31].includes((b >> 5) & 31)); assert.equal(b & 31, 1);
  const m = encode1553({ xfer: 'MODE', rt: 3, mc: 2 }).cmdWord;
  assert.equal(m >> 11, 3); assert.equal((m >> 10) & 1, 1); assert.equal(m & 31, 2);
  assert.equal((encode1553({ xfer: 'BCAST', mc: 17, dataWords: [1] }).cmdWord >> 10) & 1, 0);
});
test('can_term corrupts exactly 1 in 3 data frames on a CAN bus', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_term', true); for (let i = 0; i < 60; i++) sim.tick(0.05);
  const arr = sim.log.filter(e => !e.isCanError && e.busId === 'can_j1939').reverse();
  const first = arr.findIndex(e => !e.ok);
  const run = arr.slice(first - 2); // the fault cycle starts two good frames before the first corrupted one
  assert.ok(run.length >= 30);
  run.forEach((e, i) => assert.equal(!e.ok, i % 3 === 2, `frame ${i}`));
  const checked = 1;
  assert.ok(checked > 0);
});

summary();
