// Pure Node.js test suite for Vehicle Bus Explorer protocol codecs,
// discrete-event simulation engine, fault confinement, and all 9 Vehicle Packs.

import assert from 'node:assert/strict';
import {
  encode1553,
  encodeArinc429,
  encodeJ1939,
  encode1760,
  encodeVictoryGbE,
  encodeArinc818,
  canBitStuff,
  canBitDestuff,
  canCrc15,
} from '../js/core/bus_protocols.js';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { listVehiclePacks, getVehiclePack } from '../js/vehicles/index.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running Vehicle Bus Explorer Core Test Suite...\n');

// ── 1. Protocol Codecs ───────────────────────────────────────────────────────
test('MIL-STD-1553B encodes valid odd-parity words & catches single-bit flip', () => {
  const ok = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [0x1234, 0xABCD], busChannel: 'A' });
  assert.equal(ok.ok, true);
  assert.equal(ok.parityOk, true);
  assert.equal(ok.words.length, 4); // CMD + STS + 2 DATA
  assert.equal(ok.wireUs, 88);

  const bad = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [0x1234, 0xABCD], corruptWordIdx: 2, corruptBitIdx: 3 });
  assert.equal(bad.parityOk, false);
  assert.equal(bad.ok, false);
});

test('ARINC 429 encodes octal label 203, SSM Normal, odd parity & catches bit flip', () => {
  const ok = encodeArinc429({ labelOctal: 0o203, sdi: 1, bnrValue: 1850, ssm: 3 });
  assert.equal(ok.ok, true);
  assert.equal(ok.labelOctal, '203');
  assert.equal(ok.parityOk, true);

  const bad = encodeArinc429({ labelOctal: 0o203, sdi: 1, bnrValue: 1850, ssm: 3, corruptBitIdx: 12 });
  assert.equal(bad.parityOk, false);
  assert.equal(bad.ok, false);
});

test('SAE J1939 CAN 2.0B computes CRC-15, round-trips ISO 11898 bit stuffing & catches flip', () => {
  const bits = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1];
  const { stuffed, stuffCount } = canBitStuff(bits);
  assert.ok(stuffCount >= 3, 'Expected at least 3 stuff bits');
  assert.deepEqual(canBitDestuff(stuffed), bits);

  const ok = encodeJ1939({ priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: [0xF0, 0xC8, 0xC8, 0x80, 0x3A, 0x00, 0x80, 0xFF] });
  assert.equal(ok.ok, true);
  assert.equal(ok.crcOk, true);
  assert.equal(ok.pgnHex, '0xF004');
  assert.ok(ok.stuffCount >= 1);

  const bad = encodeJ1939({ priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: [0xF0, 0xC8, 0xC8, 0x80, 0x3A, 0x00, 0x80, 0xFF], corruptBitIdx: 42 });
  assert.equal(bad.crcOk, false);
  assert.equal(bad.ok, false);
});

test('MIL-STD-1760E computes Word 31 2s-complement checkword & catches corruption', () => {
  const ok = encode1760({ station: 14, sa: 12, storeType: 'AGM-114R', headerWord: 0xA1FF, payloadWords: [8, 1200, 1] });
  assert.equal(ok.ok, true);
  assert.equal(ok.checkwordOk, true);

  const bad = encode1760({ station: 14, sa: 12, storeType: 'AGM-114R', headerWord: 0xA1FF, payloadWords: [8, 1200, 1], corruptWordIdx: 1, corruptBitIdx: 5 });
  assert.equal(bad.checkwordOk, false);
  assert.equal(bad.ok, false);
});

test('GbE / VICTORY & ARINC 818 compute IEEE 802.3 CRC-32 FCS & catch corruption', () => {
  const gOk = encodeVictoryGbE({ vlan: 20, service: 'SharedPNT', payloadText: '{"hdg":45}' });
  assert.equal(gOk.fcsOk, true);
  const gBad = encodeVictoryGbE({ vlan: 20, service: 'SharedPNT', payloadText: '{"hdg":45}', corruptByteIdx: 3 });
  assert.equal(gBad.fcsOk, false);

  const fOk = encodeArinc818({ objectId: 0x04, streamName: 'FLIR', frameSeq: 12 });
  assert.equal(fOk.crcOk, true);
  const fBad = encodeArinc818({ objectId: 0x04, streamName: 'FLIR', frameSeq: 12, corruptCrc: true });
  assert.equal(fBad.crcOk, false);
});

// ── 2. All 9 Vehicle Packs & Every Variant ───────────────────────────────────
test('All 9 military vehicle packs and all variants load, transmit, and populate signals', () => {
  const packs = listVehiclePacks();
  assert.equal(packs.length, 9, `Expected 9 packs, got ${packs.length}`);
  const sim = new BusSimEngine();

  let totalVariants = 0;
  for (const pack of packs) {
    for (const v of pack.variants) {
      totalVariants++;
      sim.loadVehicle(pack, v.id);
      for (let i = 0; i < 12; i++) sim.tick(0.05);
      const txSum = Array.from(sim.busState.values()).reduce((a, b) => a + b.txCount, 0);
      assert.ok(txSum > 5, `${pack.id}/${v.id} should transmit frames`);
      assert.ok(sim.receivedSignals.size >= 3, `${pack.id}/${v.id} should receive bus-fed signals`);
    }
  }
  assert.ok(totalVariants >= 30, `Expected >=30 variants across 9 platforms, got ${totalVariants}`);
});

// ── 3. Dynamic Variant Hot-Swap Deltas ───────────────────────────────────────
test('Variant deltas dynamically add 1760E & radar buses (MH-60M DAP & M-SHORAD)', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.equal(sim.busState.has('b1760_sms'), false);

  sim.loadVehicle(getVehiclePack('uh60'), 'mh60m_dap');
  assert.equal(sim.busState.has('b1760_sms'), true);
  assert.equal(sim.nodeState.has('tfradar'), true);

  sim.loadVehicle(getVehiclePack('stryker'), 'mshorad');
  assert.equal(sim.busState.has('b1760_shorad'), true);
  assert.equal(sim.nodeState.has('rps42'), true);
});

// ── 4. Failover, Isolation, CAN Bus-Off, Babbler & Power Load Shedding ──────
test('UH-60 MIL-STD-1553B Bus A cut fails over to Bus B; dual cut makes torque STALE', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('cut_1553_a', true);
  for (let i = 0; i < 12; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('b1553_flt').activeChannel, 'B');
  assert.equal(sim.getSignal('torque').status, 'OK');

  // Now sever redundant Bus B and advance past stale threshold
  sim.toggleFault('cut_1553_b', true);
  for (let i = 0; i < 30; i++) sim.tick(0.05);
  assert.equal(sim.getSignal('torque').status, 'STALE');
  // ARINC 429 Altitude remains completely isolated and fresh!
  assert.equal(sim.getSignal('alt').status, 'OK');
});

test('HMMWV SAE J1939 CAN-H short drives TEC → ERROR-PASSIVE → BUS-OFF & recovers', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('hmmwv'), 'm1151_crows');
  sim.toggleFault('can_short', true);
  for (let i = 0; i < 35; i++) sim.tick(0.05);
  const canBus = sim.busState.get('can_j1939');
  assert.equal(canBus.canMode, 'BUS-OFF');
  assert.ok(canBus.tec >= 256);

  sim.repairAllFaults();
  assert.equal(canBus.canMode, 'ERROR-ACTIVE');
  assert.equal(canBus.tec, 0);
});

test('4-Layer Isolation: GbE Switch fail does not affect Layer 1 1553B', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const before = sim.busState.get('b1553_flt').txCount;
  sim.toggleFault('gbe_switch', true);
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.ok(sim.busState.get('b1553_flt').txCount > before);
  assert.equal(sim.busState.get('gbe_caas').switchFailed, true);
});

test('Babbling RT is isolated after 5 illegal frames', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('babbler', true);
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  const babbler = Array.from(sim.nodeState.values()).find(n => n.babbling);
  assert.ok(babbler && babbler.isolated, 'Babbling node should be isolated');
});

test('M1A2 SEPv3 generator failure sheds Layer 2/3 loads; Silent APU restores them', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('abrams'), 'm1a2_sepv3_trophy');
  sim.toggleFault('gen_fail', true);
  sim.tick(0.05);
  assert.equal(sim.getPowerTelemetry().shedding, true);
  assert.equal(sim.nodeState.get('trophy').shed, true);
  assert.equal(sim.nodeState.get('fcc').shed, false); // Layer 1 protected!

  sim.setControl('apuOn', true);
  sim.tick(0.05);
  assert.equal(sim.getPowerTelemetry().shedding, false);
  assert.equal(sim.nodeState.get('trophy').shed, false);
});

console.log(`\nALL ${passed} TESTS PASSED.`);
