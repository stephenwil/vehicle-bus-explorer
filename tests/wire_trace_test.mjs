// Wire trace tests: bit-level scope/logic-analyser traces from decoded frames.
import assert from 'node:assert/strict';
import { test, summary } from './harness.mjs';
import {
  encode1553, encode1760, encodeStanag3910, encodeArinc429, encodeCan11, encodeJ1939, encodeCanErrorFrame,
  encodeAs5643, encodeFibreChannel, encodeVictoryGbE, encodeArinc818,
} from '../js/core/bus_protocols.js';
import { frameToTrace } from '../js/core/wire_trace.js';

console.log('Running wire trace tests...\n');

test('1553 trace: command word starts with a 3 µs high-then-low sync and spans 20 µs', () => {
  const d = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [0x1234] });
  const t = frameToTrace({ protocol: '1553B', decoded: d });
  const cmd = t.fields.find(f => f.lane === 'word' && f.label === 'CMD');
  assert.equal(cmd.endUs - cmd.startUs, 20);
  assert.ok(t.samples.find(s => s.tUs >= 0.2 && s.tUs < 1.4).v > 0);
  assert.ok(t.samples.find(s => s.tUs >= 1.6 && s.tUs < 2.9).v < 0);
  // RT_BC: CMD + 8 µs gap + STS + DATA = 3 words * 20 + 8 (the brief's 88 did not match the encoder)
  assert.equal(Math.round(t.durationUs), 68);
  assert.equal(t.durationUs, d.wireUs);
});

test('1553 data word sync is low-then-high; command fields RT/T-R/SA/WC follow decoder bit layout', () => {
  const d = encode1553({ rt: 4, tr: 0, sa: 2, dataWords: [0xFFFF] });
  const t = frameToTrace({ protocol: '1553B', decoded: d });
  const data = t.fields.find(f => f.lane === 'word' && f.label === 'DATA');
  assert.ok(t.samples.find(s => s.tUs >= data.startUs + 0.2 && s.tUs < data.startUs + 1.4).v < 0);
  assert.ok(t.samples.find(s => s.tUs >= data.startUs + 1.6 && s.tUs < data.startUs + 2.9).v > 0);
  const f = t.fields.filter(x => x.lane === 'field').slice(0, 4);
  assert.deepEqual(f.map(x => x.label), ['RT', 'T/R', 'SA', 'WC']);
  assert.deepEqual(f.map(x => x.startUs), [3, 8, 9, 14]);
  assert.equal(f[0].value, '4');
  assert.ok(t.fields.some(x => x.lane === 'gap'));
});

test('1553 trace marks the flipped word as error', () => {
  const d = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [1, 2], corruptWordIdx: 2, corruptBitIdx: 3 });
  assert.ok(frameToTrace({ protocol: '1553B', decoded: d }).fields.some(f => f.lane === 'word' && f.error));
  const ok = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [1, 2] });
  assert.ok(!frameToTrace({ protocol: '1553B', decoded: ok }).fields.some(f => f.error));
});

test('1760E and STANAG 3910 traces: 1553 words plus optical burst field', () => {
  const t1 = frameToTrace({ protocol: '1760E', decoded: encode1760({}) });
  assert.ok(t1.fields.some(f => f.lane === 'word' && f.label === 'CMD'));
  const d = encodeStanag3910({ hsWordCount: 32 });
  const t3 = frameToTrace({ protocol: 'STANAG3910', decoded: d });
  const opt = t3.fields.find(f => f.lane === 'optical');
  assert.ok(Math.abs(opt.endUs - opt.startUs - d.hsUs) < 1e-9);
  assert.equal(opt.startUs, d.lsCmd.wireUs);
  assert.ok(t3.durationUs >= opt.endUs);
});

test('ARINC 429 trace returns to null between bits and labels the octal label', () => {
  const d = encodeArinc429({ labelOctal: 0o203, bnrValue: 1850, ssm: 3 });
  const t = frameToTrace({ protocol: 'ARINC429', decoded: d });
  assert.ok(t.samples.some(s => s.v === 0));
  assert.ok(t.samples.some(s => s.v === 10) && t.samples.some(s => s.v === -10));
  assert.equal(t.fields.find(f => f.lane === 'label').value, '203');
  assert.deepEqual(['label', 'sdi', 'data', 'ssm', 'parity'].map(l => t.fields.filter(f => f.lane === l).length), [1, 1, 1, 1, 1]);
  const bit = d.wireUs / 36;
  assert.equal(t.fields.find(f => f.lane === 'label').endUs, 8 * bit);
  assert.equal(t.fields.find(f => f.lane === 'parity').startUs, 31 * bit);
});

test('ARINC 429 bit time tracks speedKbps', () => {
  const t = frameToTrace({ protocol: 'ARINC429', decoded: encodeArinc429({ labelOctal: 0o203, speedKbps: 12.5 }) });
  assert.equal(t.fields.find(f => f.lane === 'label').endUs, 8 * 80);
  assert.equal(t.durationUs, 36 * 80);
});

test('ARINC 429 corrupted parity sets error on the parity field', () => {
  const d = encodeArinc429({ labelOctal: 0o203, bnrValue: 5, corruptBitIdx: 12 });
  const t = frameToTrace({ protocol: 'ARINC429', decoded: d });
  assert.ok(t.fields.find(f => f.lane === 'parity').error);
});

test('CAN trace has one stuff span per stuff bit and ends with EOF', () => {
  const d = encodeCan11({ id11: 0x120, dataBytes: [0x1C, 0xE8, 0xD6, 0x36, 0x02, 0x10, 0x00, 0x5A] });
  const t = frameToTrace({ protocol: 'CAN11', decoded: d });
  assert.equal(t.fields.filter(f => f.lane === 'stuff').length, d.stuffCount);
  assert.equal(t.fields.filter(f => f.lane === 'field').at(-1).label, 'EOF');
  assert.equal(t.fields.filter(f => f.lane === 'field')[0].label, 'SOF');
  assert.ok(Math.abs(t.durationUs - d.wireUs) < 1e-6);
  assert.ok(t.samples.some(s => s.v === 2) && t.samples.some(s => s.v === 0));
  assert.equal(t.samples[0].v, 2); // SOF is dominant
});

test('CAN CRC corruption flags the CRC field; J1939 also traces', () => {
  const d = encodeCan11({ id11: 0x120, dataBytes: [1, 2], corruptBitIdx: 20 });
  const t = frameToTrace({ protocol: 'CAN11', decoded: d });
  assert.ok(t.fields.some(f => f.lane === 'field' && f.error));
  const j = encodeJ1939({ pgn: 0xF004, dataBytes: [1, 2, 3, 4, 5, 6, 7, 8] });
  const tj = frameToTrace({ protocol: 'J1939', decoded: j });
  assert.equal(tj.fields.filter(f => f.lane === 'stuff').length, j.stuffCount);
  assert.equal(tj.fields.filter(f => f.lane === 'field').at(-1).label, 'EOF');
});

test('CAN error frame (entry protocol is the bus, decoded is CAN_ERR) has flag and delimiter', () => {
  const act = frameToTrace({ protocol: 'CAN11', isCanError: true, decoded: encodeCanErrorFrame({ errorType: 'BIT' }) });
  assert.deepEqual(act.fields.map(f => f.label), ['flag', 'delimiter']);
  assert.equal(act.samples[0].v, 2);
  const pas = frameToTrace({ protocol: 'CAN11', isCanError: true, decoded: encodeCanErrorFrame({ passive: true }) });
  assert.equal(pas.samples[0].v, 0);
  assert.ok(Math.abs(act.durationUs - 28) < 1e-6);
});

test('envelope protocols (AS5643, FC, GBE, 818) produce header/payload/CRC spans', () => {
  for (const d of [encodeAs5643({}), encodeFibreChannel({}), encodeVictoryGbE({}), encodeArinc818({})]) {
    const t = frameToTrace({ protocol: d.protocol, decoded: d });
    assert.equal(t.kind, 'envelope');
    assert.deepEqual(t.fields.map(f => f.label).filter(l => ['header', 'payload', 'crc'].includes(l)), ['header', 'payload', 'crc']);
    const last = t.fields.at(-1);
    assert.ok(Math.abs(last.endUs - d.wireUs) < 1e-6);
  }
  const bad = encodeAs5643({ corruptCrc: true });
  assert.ok(frameToTrace({ protocol: 'AS5643', decoded: bad }).fields.find(f => f.label === 'crc').error);
});

summary();
