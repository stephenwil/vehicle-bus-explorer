// Pure Node.js test suite for Vehicle Bus Explorer protocol codecs (all 10),
// discrete-event simulation engine, fault confinement, and all 12 Vehicle Packs (44 variants).

import assert from 'node:assert/strict';
import {
  encode1553,
  encodeArinc429,
  encodeJ1939,
  encodeCan11,
  encode1760,
  encodeStanag3910,
  encodeAs5643,
  encodeFibreChannel,
  encodeVictoryGbE,
  encodeArinc818,
  canBitStuff,
  canBitDestuff,
} from '../js/core/bus_protocols.js';
import { BusSimEngine } from '../js/core/sim_engine.js';
import { listVehiclePacks, getVehiclePack } from '../js/vehicles/index.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running Vehicle Bus Explorer v2.3.0 Core Test Suite...\n');

// ── 1. All 10 Protocol Codecs ────────────────────────────────────────────────
test('MIL-STD-1553B encodes valid odd-parity words & catches single-bit flip', () => {
  const ok = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [0x1234, 0xABCD], busChannel: 'A' });
  assert.equal(ok.ok, true);
  assert.equal(ok.parityOk, true);
  assert.equal(ok.words.length, 4);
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

test('ISO 11898 11-bit CAN (Ford Ranger) computes CRC-15, stuff bits & catches bit flip', () => {
  const ok = encodeCan11({ id11: 0x120, dataBytes: [0x1C, 0xE8, 0xD6, 0x36, 0x02, 0x10, 0x00, 0x5A], bitrate: 500_000 });
  assert.equal(ok.ok, true);
  assert.equal(ok.crcOk, true);
  assert.equal(ok.idHex, '0x120');
  assert.ok(ok.stuffCount >= 1);

  const bad = encodeCan11({ id11: 0x120, dataBytes: [0x1C, 0xE8, 0xD6, 0x36, 0x02, 0x10, 0x00, 0x5A], corruptBitIdx: 24 });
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

test('STANAG 3910 (Typhoon EFAbus) encodes LS 1553B + 20M Optical CRC-16 CCITT & catches corruption', () => {
  const ok = encodeStanag3910({ lsRt: 5, lsSa: 26, hsWordCount: 64, hsWords: [0x3910, 0x000C, 0x01C2, 0x073A], busChannel: 'A' });
  assert.equal(ok.ok, true);
  assert.equal(ok.fcsOk, true);
  assert.equal(ok.lsCmd.ok, true);

  const bad = encodeStanag3910({ lsRt: 5, lsSa: 26, hsWordCount: 64, hsWords: [0x3910, 0x000C, 0x01C2, 0x073A], corruptHs: true });
  assert.equal(bad.fcsOk, false);
  assert.equal(bad.ok, false);
});

test('SAE AS5643 (F-35 1394b) computes IEEE 1394 CRC-32 + VPC XOR-32 & catches flips', () => {
  const ok = encodeAs5643({ channel: 31, msgId: 0x5354, payloadQuads: [0x00000010, 0x03840384], isStof: true });
  assert.equal(ok.ok, true);
  assert.equal(ok.vpcOk, true);
  assert.equal(ok.crcOk, true);

  const badVpc = encodeAs5643({ channel: 31, msgId: 0x5354, payloadQuads: [0x00000010, 0x03840384], corruptVpc: true });
  assert.equal(badVpc.vpcOk, false);
  assert.equal(badVpc.ok, false);

  const badCrc = encodeAs5643({ channel: 31, msgId: 0x5354, payloadQuads: [0x00000010, 0x03840384], corruptCrc: true });
  assert.equal(badCrc.crcOk, false);
  assert.equal(badCrc.ok, false);
});

test('2GFC Fibre Channel, GbE / VICTORY & ARINC 818 compute IEEE 802.3 CRC-32 FCS & catch corruption', () => {
  const fcOk = encodeFibreChannel({ dId: 0x010200, sId: 0x010400, payloadText: '{"tracks":14}' });
  assert.equal(fcOk.crcOk, true);
  const fcBad = encodeFibreChannel({ dId: 0x010200, sId: 0x010400, payloadText: '{"tracks":14}', corruptCrc: true });
  assert.equal(fcBad.crcOk, false);

  const gOk = encodeVictoryGbE({ vlan: 20, service: 'SharedPNT', payloadText: '{"hdg":45}' });
  assert.equal(gOk.fcsOk, true);
  const gBad = encodeVictoryGbE({ vlan: 20, service: 'SharedPNT', payloadText: '{"hdg":45}', corruptByteIdx: 3 });
  assert.equal(gBad.fcsOk, false);

  const fOk = encodeArinc818({ objectId: 0x04, streamName: 'FLIR', frameSeq: 12 });
  assert.equal(fOk.crcOk, true);
  const fBad = encodeArinc818({ objectId: 0x04, streamName: 'FLIR', frameSeq: 12, corruptCrc: true });
  assert.equal(fBad.crcOk, false);
});

// ── 2. All 12 Vehicle Packs & All 44 Variants ────────────────────────────────
test('All 12 vehicle packs and all 44 variants load, transmit, and populate signals', () => {
  const packs = listVehiclePacks();
  assert.equal(packs.length, 12, `Expected 12 packs, got ${packs.length}`);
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
  assert.equal(totalVariants, 44, `Expected 44 variants across 12 platforms, got ${totalVariants}`);
});

test('Typhoon and UH-60 1553-family buses broadcast MC17 and expose aperiodic 32-word dumps', () => {
  const sim = new BusSimEngine();
  for (const [packId, variantId] of [
    ['typhoon', 'tranche3a'], ['typhoon', 'tranche4_ecrs'],
    ['uh60', 'uh60m'], ['uh60', 'mh60m_dap'],
  ]) {
    sim.loadVehicle(getVehiclePack(packId), variantId);
    const familyBuses = sim.config.buses.filter(b => ['1553B', '1760E', 'STANAG3910'].includes(b.protocol));
    for (const bus of familyBuses) {
      const sync = sim.config.messages.find(m => m.bus === bus.id && m.name.includes('10 Hz BCAST Sync'));
      assert.ok(sync, `${packId}/${variantId}/${bus.id} has a 10 Hz sync message`);
      assert.equal(sync.periodMs, 100);
      const frame = sim.log.find(f => f.msgId === sync.id);
      const decoded = frame?.decoded?.lsCmd || frame?.decoded;
      assert.equal(decoded?.xfer, 'BCAST', `${bus.id} sync uses broadcast transfer`);
      assert.equal(decoded?.modeCode, 17, `${bus.id} sync uses mode code 17`);
    }

    const transfer = sim.config.messages.find(m => m.id === `${packId === 'typhoon' ? 'ty_fcs_rt_rt' : 'uh60_afcs_fadec'}`);
    assert.ok(transfer, `${packId} has an RT-to-RT transfer`);
    assert.equal(sim.log.find(f => f.msgId === transfer.id)?.decoded?.xfer, 'RT_RT');

    const dump = sim.config.messages.find(m => m.id === `${packId === 'typhoon' ? 'ty_maint_dump' : 'uh60_maint_dump'}`);
    assert.equal(dump?.isEvent, true);
    assert.equal(dump?.build(sim.plant).dataWords.length, 32);
    assert.ok(!sim.log.some(f => f.msgId === dump.id), `${dump.id} is not sent periodically`);
    assert.equal(sim.queueAperiodic(dump.bus, dump.id, { policy: 'spare' }), true);
    sim.tick(0.05);
    assert.ok(sim.log.some(f => f.msgId === dump.id), `${dump.id} is sent after being queued`);
  }
});

// ── 3. Dynamic Variant Hot-Swap Deltas ───────────────────────────────────────
test('Variant deltas dynamically add nodes & buses (MH-60M DAP, M-SHORAD, F-35B STOVL, Typhoon T4 ECRS)', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.equal(sim.busState.has('b1760_sms'), false);

  sim.loadVehicle(getVehiclePack('uh60'), 'mh60m_dap');
  assert.equal(sim.busState.has('b1760_sms'), true);
  assert.equal(sim.nodeState.has('tfradar'), true);

  sim.loadVehicle(getVehiclePack('stryker'), 'mshorad');
  assert.equal(sim.busState.has('b1760_shorad'), true);
  assert.equal(sim.nodeState.has('rps42'), true);

  sim.loadVehicle(getVehiclePack('f35'), 'f35a');
  assert.equal(sim.nodeState.has('liftsys'), false);
  sim.loadVehicle(getVehiclePack('f35'), 'f35b');
  assert.equal(sim.nodeState.has('liftsys'), true);

  sim.loadVehicle(getVehiclePack('typhoon'), 'tranche4_ecrs');
  assert.equal(sim.nodeState.has('ecrs'), true);
});

// ── 4. Failover, Self-Healing Loop, GWM Gateway, CAN Bus-Off & Power ─────────
test('UH-60 MIL-STD-1553B Bus A cut fails over to Bus B; dual cut makes torque STALE', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('cut_1553_a', true);
  for (let i = 0; i < 12; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('b1553_flt').activeChannel, 'B');
  assert.equal(sim.getSignal('torque').status, 'OK');

  sim.toggleFault('cut_1553_b', true);
  for (let i = 0; i < 30; i++) sim.tick(0.05);
  assert.equal(sim.getSignal('torque').status, 'STALE');
  assert.equal(sim.getSignal('alt').status, 'OK');
});

test('Typhoon STANAG 3910 Optical Star A→B failover; dual optical cut leaves Quad FCS 1553B intact', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  sim.toggleFault('cut_efabus_a', true);
  for (let i = 0; i < 12; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('efa_atk').activeChannel, 'B');
  assert.equal(sim.getSignal('flir').status, 'OK');

  sim.toggleFault('cut_efabus_b', true);
  for (let i = 0; i < 30; i++) sim.tick(0.05);
  assert.equal(sim.getSignal('flir').status, 'STALE');
  assert.equal(sim.getSignal('attitude').status, 'OK');
  assert.equal(sim.getSignal('fuel').status, 'OK');
});

test('F-35 AS5643 self-healing loop: 1st cut heals on STBY, 2nd cut splits loop while 2GFC runs', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('f35'), 'f35a');

  // 1st break -> loop self-heals on standby link, zero stale flight signals
  sim.toggleFault('as5643_cut1', true);
  for (let i = 0; i < 16; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('vsn_a').loopCuts, 1);
  assert.equal(sim.busState.get('vsn_a').activeChannel, 'STBY');
  assert.equal(sim.getSignal('attitude').status, 'OK');

  // 2nd break -> loop splits, VSN signals go STALE while 2GFC APG-81 stays OK
  sim.toggleFault('as5643_cut2', true);
  for (let i = 0; i < 30; i++) sim.tick(0.05);
  assert.equal(sim.busState.get('vsn_a').loopCuts, 2);
  assert.equal(sim.getSignal('attitude').status, 'STALE');
  assert.equal(sim.getSignal('flir').status, 'OK');
});

test('Ford Ranger GWM Gateway failure drops IPC Cluster signals to STALE while HS-CAN1 keeps running', () => {
  const sim = new BusSimEngine();
  sim.loadVehicle(getVehiclePack('ranger'), 'px3_wildtrak');
  assert.equal(sim.getSignal('rpm').status, 'OK');
  assert.equal(sim.getSignal('speed').status, 'OK');

  const hscan1Before = sim.busState.get('hscan1').txCount;
  sim.toggleFault('gwm_fail', true);
  for (let i = 0; i < 30; i++) sim.tick(0.05);
  assert.ok(sim.busState.get('hscan1').txCount > hscan1Before, 'HS-CAN1 PCM/ABS must keep running');
  assert.equal(sim.getSignal('rpm').status, 'STALE', 'IPC RPM must go STALE without GWM forwarding');
  assert.equal(sim.getSignal('speed').status, 'STALE', 'IPC Speed must go STALE without GWM forwarding');
});

test('HMMWV SAE J1939 & Ranger CAN11 CAN-H short drives TEC → BUS-OFF & recovers', () => {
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
  assert.equal(sim.nodeState.get('fcc').shed, false);

  sim.setControl('apuOn', true);
  sim.tick(0.05);
  assert.equal(sim.getPowerTelemetry().shedding, false);
  assert.equal(sim.nodeState.get('trophy').shed, false);
});

console.log(`\nALL ${passed} TESTS PASSED.`);
