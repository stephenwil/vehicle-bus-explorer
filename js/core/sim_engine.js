// Discrete-Event Multi-Bus Simulation Engine (10 Protocols)
// Drives vehicle physics, periodic + event schedules, dual-redundant failover,
// AS5643 self-healing loop (1st cut heals, 2nd splits), CAN TEC/REC bus-off confinement,
// gateway forwarding (Layer 1->3 GbE and automotive GWM HS-CAN1->HS-CAN3),
// power rail load shedding, bus-only signal freshness, and 3D packet animations.

import {
  BUS_META,
  encode1553,
  encodeCanErrorFrame,
  encodeArinc429,
  encodeJ1939,
  encodeCan11,
  encode1760,
  encodeStanag3910,
  encodeAs5643,
  encodeFibreChannel,
  encodeVictoryGbE,
  encodeArinc818,
} from './bus_protocols.js';
import { resolveVariantConfig } from './pack_registry.js';
import { createBusScheduler } from './bus_scheduler.js';

export const MAX_LOG = 400;
export const MAX_BUS_HISTORY = 48;

export class BusSimEngine {
  constructor() {
    this.config = null;
    this.simTime = 0;
    this.paused = false;
    this.timeDilation = 1;
    this.frameSeq = 0;

    this.plant = {};
    this.busState = new Map();
    this.nodeState = new Map();
    this.activeFaults = new Set();

    this.log = [];
    this.busHistory = new Map();
    this.receivedSignals = new Map();
    this.activePackets = [];
    this.selectedFrame = null;
    this.listeners = new Set();
    this._babbleAccum = 0;
  }

  onEvent(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type, data) {
    for (const fn of this.listeners) fn(type, data);
  }

  loadVehicle(pack, variantId) {
    this.config = resolveVariantConfig(pack, variantId);
    this.simTime = 0;
    this.frameSeq = 0;
    this.activeFaults.clear();
    this.log = [];
    this.receivedSignals.clear();
    this.activePackets = [];
    this.selectedFrame = null;
    this._babbleAccum = 0;

    const isAir = pack.domain === 'air';
    this.plant = {
      running: true,
      apuOn: false,
      throttle: isAir ? 68 : 42,
      collective: isAir ? 55 : 0,
      pitch: 0,
      roll: 0,
      steer: 0,
      turretAz: 0,
      gunElev: 4,
      radarOn: true,
      masterArm: false,
      apsArmed: true,
      stovlMode: false,
      fourWd: false,
      accOn: true,
      fuelPct: 84,
      airspeedKt: isAir ? (pack.cruiseKt || 150) * 0.85 : 0,
      speedKph: isAir ? 0 : 62,
      altitudeFt: isAir ? 1850 : 0,
      headingDeg: 45,
      engineRpm: isAir ? 96 : 1850,
      torquePct: isAir ? 72 : 54,
      storesRemaining: pack.defaultStores ?? 4,
      ...(pack.initialPlant || {}),
    };

    this.busState.clear();
    this.busHistory.clear();
    for (const b of this.config.buses) {
      this.busState.set(b.id, {
        ...b,
        meta: BUS_META[b.protocol],
        activeChannel: 'A',
        channelAOk: true,
        channelBOk: b.redundant !== false,
        loopCuts: 0, // AS5643 self-healing loop: 0=closed, 1=healed(standby active), 2=split
        shortCanH: false,
        termAOk: true,
        termBOk: true,
        tec: 0,
        rec: 0,
        canMode: 'ERROR-ACTIVE',
        switchFailed: false,
        fiberCut: false,
        txCount: 0,
        errCount: 0,
        utilPct: 0,
        lastFrame: null,
      });
      this.busHistory.set(b.id, []);
    }

    this.nodeState.clear();
    for (const n of this.config.nodes) {
      this.nodeState.set(n.id, {
        ...n,
        powered: true,
        isolated: false,
        babbling: false,
        shed: false,
        txCount: 0,
        rxCount: 0,
        errCount: 0,
        rxSignals: new Map(),
      });
    }

    // One scheduler per bus; wire time comes from a dry-run encode of each message
    for (const bs of this.busState.values()) {
      const msgs = this.config.messages.filter(m => m.bus === bs.id);
      const wire = new Map(msgs.map(m => [m, this._dryRun(bs, m)]));
      bs.scheduler = createBusScheduler(bs, msgs, {
        wireUs: (m) => wire.get(m) ?? this._dryRun(bs, m),
        canSend: (m) => this._canSend(m),
      });
    }

    for (let k = 0; k < 28; k++) {
      this._advanceSim(0.025, false);
    }
    this.selectedFrame = this.log.find(f => !f.isSystem) || null;
    this.emit('loaded', this.config);
  }

  setControl(key, value) {
    this.plant[key] = value;
    this.emit('control', { key, value });
  }

  triggerEventMessage(msgId) {
    const msg = this.config.messages.find(m => m.id === msgId)
      || this.config.messages.find(m => m.protocol === '1760E' || m.isEvent);
    return msg ? this.queueAperiodic(msg.bus, msg.id, { policy: 'spare' }) : false;
  }

  // Queue an aperiodic message on a bus: 'spare' uses leftover minor-frame time, 'immediate' goes first.
  queueAperiodic(busId, msgId, { policy = 'spare', count = 1 } = {}) {
    const bs = this.busState.get(busId);
    const msg = this.config.messages.find(m => m.id === msgId && m.bus === busId);
    if (!bs || !msg) return false;
    bs.scheduler.enqueue(msg, { policy, count });
    return true;
  }

  getBusTiming(busId) {
    const bs = this.busState.get(busId);
    if (!bs) return null;
    return { ...bs.scheduler.stats(), spareQueued: bs.scheduler.spareQueued() };
  }

  _canSend(msg) {
    const n = this.nodeState.get(msg.src);
    return !!n && n.powered && !n.shed && !n.isolated && !(msg.requiresRadar && !this.plant.radarOn);
  }

  // ── Fault Injection ────────────────────────────────────────────────────────
  toggleFault(faultId, forceState = null) {
    const active = forceState !== null ? forceState : !this.activeFaults.has(faultId);
    if (active) this.activeFaults.add(faultId);
    else this.activeFaults.delete(faultId);

    this._recomputeFaultEffects(faultId, active);
    this.emit('fault', { faultId, active });
    return active;
  }

  repairAllFaults() {
    this.activeFaults.clear();
    for (const bs of this.busState.values()) {
      bs.channelAOk = true;
      bs.channelBOk = bs.redundant !== false;
      bs.activeChannel = 'A';
      bs.loopCuts = 0;
      bs.shortCanH = false;
      bs.termAOk = true;
      bs.termBOk = true;
      bs.tec = 0;
      bs.rec = 0;
      bs.canMode = 'ERROR-ACTIVE';
      bs.switchFailed = false;
      bs.fiberCut = false;
    }
    for (const ns of this.nodeState.values()) {
      ns.powered = true;
      ns.isolated = false;
      ns.babbling = false;
      ns.shed = false;
    }
    this._pushSystemLog('REPAIR', 'All faults cleared; redundant buses, self-healing loops, CAN counters & power rails restored.');
    this.emit('fault', { faultId: 'REPAIR_ALL', active: false });
  }

  _recomputeFaultEffects(changedId, active) {
    for (const bs of this.busState.values()) {
      bs.channelAOk = true;
      bs.channelBOk = bs.redundant !== false;
      bs.loopCuts = 0;
      bs.shortCanH = false;
      bs.termAOk = true;
      bs.switchFailed = false;
      bs.fiberCut = false;
      if (!active && changedId === 'can_short') {
        bs.tec = 0; bs.rec = 0; bs.canMode = 'ERROR-ACTIVE';
      }
    }
    for (const ns of this.nodeState.values()) {
      ns.babbling = false;
      ns.shed = false;
      ns.powered = !this.activeFaults.has(`power_off:${ns.id}`);
      if (!this.activeFaults.has('babbler')) ns.isolated = false;
    }

    const bus1553 = this._findBusByProtocol('1553B');
    const bus3910 = this._findBusByProtocol('STANAG3910');
    const busAs = this._findBusByProtocol('AS5643');
    const busFc = this._findBusByProtocol('FC');
    const busCan = this._findBusByProtocol('J1939') || this._findBusByProtocol('CAN11');
    const busGbe = this._findBusByProtocol('GBE');
    const bus818 = this._findBusByProtocol('ARINC818');
    const bus1760 = this._findBusByProtocol('1760E');

    if (this.activeFaults.has('cut_1553_a') && bus1553) {
      bus1553.channelAOk = false;
      if (bus1553.channelBOk) bus1553.activeChannel = 'B';
    }
    if (this.activeFaults.has('cut_1553_b') && bus1553) bus1553.channelBOk = false;
    if (bus1553 && bus1553.channelAOk) bus1553.activeChannel = 'A';

    if (this.activeFaults.has('cut_efabus_a') && bus3910) {
      bus3910.channelAOk = false;
      if (bus3910.channelBOk) bus3910.activeChannel = 'B';
    }
    if (this.activeFaults.has('cut_efabus_b') && bus3910) bus3910.channelBOk = false;
    if (bus3910 && bus3910.channelAOk) bus3910.activeChannel = 'A';

    if (busAs) {
      if (this.activeFaults.has('as5643_cut1')) busAs.loopCuts++;
      if (this.activeFaults.has('as5643_cut2')) busAs.loopCuts++;
      busAs.activeChannel = busAs.loopCuts === 1 ? 'STBY' : 'A';
    }

    if (busFc) {
      if (this.activeFaults.has('fc_sw_a')) {
        busFc.channelAOk = false;
        if (busFc.channelBOk) busFc.activeChannel = 'SW-B';
      }
      if (this.activeFaults.has('fc_sw_b')) busFc.channelBOk = false;
      if (busFc.channelAOk) busFc.activeChannel = 'SW-A';
    }

    if (this.activeFaults.has('can_short') && busCan) busCan.shortCanH = true;
    if (this.activeFaults.has('can_term') && busCan) busCan.termAOk = false;
    if (this.activeFaults.has('gbe_switch') && busGbe) busGbe.switchFailed = true;
    if (this.activeFaults.has('fiber_cut') && bus818) bus818.fiberCut = true;
    if (this.activeFaults.has('stores_cut') && bus1760) {
      bus1760.channelAOk = false;
      bus1760.channelBOk = false;
    }
    if (this.activeFaults.has('gwm_fail')) {
      const gwm = this.nodeState.get('gwm');
      if (gwm) gwm.powered = false;
    }
    if (this.activeFaults.has('babbler')) {
      const target = this.config.nodes.find(n => n.layer === 1 && !n.isController) || this.config.nodes[1];
      if (target) this.nodeState.get(target.id).babbling = true;
    }
    if (this.activeFaults.has('gen_fail') && !this.plant.apuOn) {
      for (const ns of this.nodeState.values()) {
        if (ns.layer >= 2 && ns.sheddable !== false) ns.shed = true;
      }
    }

    const fDef = (this.config.faults || []).find(f => f.id === changedId);
    if (changedId.startsWith('power_off:')) {
      const nid = changedId.split(':')[1];
      const n = this.nodeState.get(nid);
      this._pushSystemLog(active ? 'FAULT' : 'CLEAR', `${n?.name || nid} ${active ? 'POWERED OFF' : 'power restored'}.`);
    } else if (fDef) {
      this._pushSystemLog(active ? 'FAULT' : 'CLEAR', `${fDef.label}: ${active ? fDef.effect : 'Cleared / nominal.'}`);
    }
  }

  _findBusByProtocol(proto) {
    for (const bs of this.busState.values()) {
      if (bs.protocol === proto) return bs;
    }
    return null;
  }

  _pushSystemLog(tag, text, isErr = false) {
    this.log.unshift({
      seq: ++this.frameSeq, ts: this.simTime, isSystem: true, tag, summary: text,
      ok: !isErr && tag !== 'FAULT', busId: 'SYS', protocol: 'SYS', src: 'SIM', dst: [],
    });
    if (this.log.length > MAX_LOG) this.log.length = MAX_LOG;
  }

  getPowerTelemetry() {
    const p = this.config.power;
    const genFail = this.activeFaults.has('gen_fail');
    const apuOn = !!this.plant.apuOn;
    const capacity = genFail ? (apuOn ? p.capacity * 0.72 : p.capacity * 0.42) : p.capacity;

    let demand = p.baseLoad;
    for (const ns of this.nodeState.values()) {
      if (ns.powered && !ns.shed) demand += (ns.powerDraw || 0);
    }
    if (this.plant.radarOn) demand += (p.radarDraw || 0);

    const loadPct = Math.min(130, (demand / Math.max(1, capacity)) * 100);
    const shedding = genFail && !apuOn;
    return {
      standard: p.standard, railLabel: p.railLabel, unit: p.unit,
      nominalCapacity: p.capacity, availableCapacity: capacity, demand, loadPct,
      genFail, apuOn, shedding,
    };
  }

  tick(realDtSec) {
    const dt = Math.min(realDtSec, 0.08);
    if (!this.paused) {
      const simDt = dt / this.timeDilation;
      this._advanceSim(simDt, true);
      this._advancePackets(dt);
    }
  }

  stepOneFrame() {
    let earliest = Infinity;
    for (const bs of this.busState.values()) {
      earliest = Math.min(earliest, bs.scheduler.nextDueSec(this.simTime));
    }
    const delta = Number.isFinite(earliest) ? Math.max(0.002, earliest - this.simTime + 0.0002) : 0.025;
    this._advanceSim(delta, true);
    this._advancePackets(0.08);
  }

  _advancePackets(dt) {
    const speedFactor = this.timeDilation >= 100 ? 0.55 : this.timeDilation >= 10 ? 0.85 : 1.45;
    for (let i = this.activePackets.length - 1; i >= 0; i--) {
      const p = this.activePackets[i];
      p.progress += dt * speedFactor;
      if (p.progress >= 1) this.activePackets.splice(i, 1);
    }
  }

  _advanceSim(simDt, spawnVisuals) {
    const t0 = this.simTime;
    this.simTime += simDt;
    this._stepPlant(simDt);

    if (this.activeFaults.has('gen_fail')) {
      for (const ns of this.nodeState.values()) {
        if (ns.layer >= 2 && ns.sheddable !== false) ns.shed = !this.plant.apuOn;
      }
    }

    if (this.activeFaults.has('babbler')) {
      this._babbleAccum += simDt;
      if (this._babbleAccum >= 0.06) {
        this._babbleAccum = 0;
        const babbler = Array.from(this.nodeState.values()).find(n => n.babbling);
        if (babbler && !babbler.isolated) {
          babbler.errCount++;
          const targetBus = this.busState.get(babbler.primaryBus) || this.busState.values().next().value;
          if (targetBus) {
            targetBus.errCount++;
            this._recordBabbleFrame(babbler, targetBus, spawnVisuals);
            if (babbler.errCount >= 5) {
              babbler.isolated = true;
              this._pushSystemLog('ISOLATE', `Controller / PHY Port-Disable isolated babbling ${babbler.name} after 5 violations — bus preserved.`);
            }
          }
        }
      }
    }

    // Every bus decides its own exact transmit times; merge them into one time-ordered stream
    const due = [];
    for (const bs of this.busState.values()) due.push(...bs.scheduler.collect(t0, this.simTime));
    due.sort((a, b) => a.tsSec - b.tsSec);
    for (const d of due) this._transmitMessage(d.msg, spawnVisuals, false, d.tsSec);
    // logged after the frames so the line stays at the top of a long burst
    for (const bs of this.busState.values()) {
      for (const e of bs.scheduler.drainEvents()) {
        if (e.type !== 'overrun') continue;
        this._pushSystemLog('OVERRUN', `FRAME OVERRUN: minor frame ${e.frame % 8} of major frame ${Math.floor(e.frame / 8)} needed ${e.usedUs} µs, but a minor frame is only 12,500 µs.`, true);
      }
    }

    for (const bs of this.busState.values()) {
      // smoothed for display: a single minor frame's load is spiky
      bs.utilPct = Math.min(100, bs.utilPct * 0.94 + bs.scheduler.stats().lastLoadPct * 0.06);
    }
  }

  _stepPlant(dt) {
    const pl = this.plant;
    const isAir = this.config.pack.domain === 'air';
    if (!pl.running) {
      pl.engineRpm = Math.max(0, pl.engineRpm - dt * 450);
      pl.airspeedKt = Math.max(0, pl.airspeedKt - dt * 25);
      pl.speedKph = Math.max(0, pl.speedKph - dt * 18);
      return;
    }

    if (isAir) {
      const targetRpm = 88 + (pl.throttle / 100) * 14;
      pl.engineRpm += (targetRpm - pl.engineRpm) * Math.min(1, dt * 3);
      pl.torquePct = Math.min(115, Math.max(15, pl.throttle * 0.72 + pl.collective * 0.45));
      const targetSpd = pl.stovlMode ? 25 : this.config.pack.cruiseKt * (pl.throttle / 75);
      pl.airspeedKt += (targetSpd - pl.airspeedKt) * Math.min(1, dt * 1.4);
      const climbFpm = (pl.collective - 50) * 45 + pl.pitch * 80;
      pl.altitudeFt = Math.max(50, Math.min(50000, pl.altitudeFt + (climbFpm / 60) * dt));
      pl.headingDeg = (pl.headingDeg + pl.roll * 0.7 * dt + 360) % 360;
      pl.fuelPct = Math.max(2, pl.fuelPct - dt * (0.004 + pl.throttle * 0.00008));
    } else {
      const targetRpm = 700 + (pl.throttle / 100) * 2400;
      pl.engineRpm += (targetRpm - pl.engineRpm) * Math.min(1, dt * 3.5);
      const targetSpd = (this.config.pack.maxKph || 70) * (pl.throttle / 100);
      pl.speedKph += (targetSpd - pl.speedKph) * Math.min(1, dt * 2.0);
      pl.torquePct = Math.min(100, Math.max(12, pl.throttle * 0.92));
      pl.headingDeg = (pl.headingDeg + pl.steer * 0.9 * dt + 360) % 360;
      pl.fuelPct = Math.max(2, pl.fuelPct - dt * (0.003 + pl.throttle * 0.00006));
    }
  }

  _recordBabbleFrame(babbler, bs, spawnVisuals) {
    let raw;
    if (bs.protocol === 'J1939') {
      raw = encodeJ1939({ priority: 0, pgn: 0xFFFF, sa: 0xEE, dataBytes: [0xFF, 0xFF, 0xDE, 0xAD, 0, 0, 0, 0], corruptBitIdx: 22 });
    } else if (bs.protocol === 'CAN11') {
      raw = encodeCan11({ id11: 0x001, dataBytes: [0xFF, 0xDE, 0xAD, 0x00, 0, 0, 0, 0], corruptBitIdx: 20 });
    } else if (bs.protocol === 'AS5643') {
      raw = encodeAs5643({ channel: 19, msgId: 0xBAD0, payloadQuads: [0xDEADBABE], corruptVpc: true });
    } else {
      raw = encode1553({ rt: babbler.rt || 9, tr: 1, sa: 31, dataWords: [0xFFFF, 0xDEAD], busChannel: bs.activeChannel, statusFlags: 0x400, corruptWordIdx: 0, corruptBitIdx: 4 });
    }

    const entry = {
      seq: ++this.frameSeq, ts: this.simTime, busId: bs.id, protocol: bs.protocol, msgId: 'BABBLE',
      src: babbler.id, dst: ['ALL'], ok: false, isError: true, isFailover: false, isGateway: false,
      headerLabel: `BABBLE ${raw.headerLabel}`,
      summary: `Rogue unscheduled TX from ${babbler.short || babbler.id} (slot/integrity violation)`,
      decoded: raw, signals: {}, wireUs: raw.wireUs,
    };
    this._recordLog(entry, bs, spawnVisuals);
  }

  // Encode one message for its bus's protocol. Shared by live transmit and the load-time wire-time dry run.
  _encodeFrame(bs, msg, srcNode, built, corruptError) {
    let decoded;
    if (bs.protocol === '1553B') {
      decoded = encode1553({
        rt: built.rt ?? srcNode.rt ?? 1, tr: built.tr ?? 1, sa: built.sa ?? 1,
        dataWords: built.dataWords || [0], busChannel: bs.activeChannel,
        xfer: built.xfer ?? null, mc: built.mc ?? null, rt2: built.rt2 ?? null, sa2: built.sa2 ?? null,
        corruptWordIdx: corruptError ? 1 : -1, corruptBitIdx: corruptError ? 5 : -1,
      });
    } else if (bs.protocol === 'ARINC429') {
      decoded = encodeArinc429({
        labelOctal: built.labelOctal ?? 0o203, sdi: built.sdi ?? 0, bnrValue: built.bnrValue ?? 0, ssm: built.ssm ?? 3,
      });
    } else if (bs.protocol === 'J1939') {
      decoded = encodeJ1939({
        priority: built.priority ?? 3, pgn: built.pgn ?? 0xF004, sa: built.sa ?? srcNode.sa ?? 0,
        dataBytes: built.dataBytes || [0, 0, 0, 0, 0, 0, 0, 0], bitrate: bs.bitrate || 500_000,
        corruptBitIdx: corruptError ? 46 : -1,
      });
    } else if (bs.protocol === 'CAN11') {
      decoded = encodeCan11({
        id11: built.id11 ?? 0x201, dataBytes: built.dataBytes || [0, 0, 0, 0, 0, 0, 0, 0],
        bitrate: bs.bitrate || 500_000, corruptBitIdx: corruptError ? 34 : -1,
      });
    } else if (bs.protocol === '1760E') {
      decoded = encode1760({
        station: built.station ?? 1, sa: built.sa ?? 12, storeType: built.storeType || 'SMART STORE',
        headerWord: built.headerWord ?? 0xA101, payloadWords: built.payloadWords || [0x0100, 0x0200],
        interlocks: {
          masterArm: !!this.plant.masterArm,
          wow: this.config.pack.domain === 'air' ? this.plant.altitudeFt < 60 : false,
          consent: !!this.plant.masterArm,
        },
        busChannel: bs.activeChannel,
      });
    } else if (bs.protocol === 'STANAG3910') {
      decoded = encodeStanag3910({
        lsRt: built.lsRt ?? srcNode.rt ?? 5, lsSa: built.lsSa ?? 26,
        hsWordCount: built.hsWordCount ?? 64, hsFc: built.hsFc ?? 0x04,
        hsDa: built.hsDa ?? 0x01, hsSa: built.hsSa ?? 0x05,
        hsWords: built.hsWords || [0x3910, 0x0040, 0x1234, 0x5678],
        busChannel: bs.activeChannel,
      });
    } else if (bs.protocol === 'AS5643') {
      decoded = encodeAs5643({
        channel: built.channel ?? 4, msgId: built.msgId ?? 0x0101, health: built.health ?? 0x00000001,
        payloadQuads: built.payloadQuads || [0x00000001, 0x00000002],
        branch: bs.activeChannel === 'STBY' ? 'A·HEAL' : 'A', isStof: !!built.isStof,
      });
    } else if (bs.protocol === 'FC') {
      decoded = encodeFibreChannel({
        dId: built.dId ?? 0x010200, sId: built.sId ?? 0x010100, oxId: (this.frameSeq + 1) & 0xFFFF,
        streamName: built.streamName || msg.name,
        payloadText: built.payloadText || JSON.stringify(built.signals || {}),
        fabric: bs.activeChannel || 'SW-A',
      });
    } else if (bs.protocol === 'GBE') {
      decoded = encodeVictoryGbE({
        vlan: built.vlan ?? 20, pcp: built.pcp ?? 5, srcIp: built.srcIp || '10.42.1.10',
        dstIp: built.dstIp || '239.42.1.255', udpPort: built.udpPort ?? 5001,
        service: built.service || msg.name,
        payloadText: built.payloadText || JSON.stringify(built.signals || {}),
        rateGbps: bs.rateGbps || 1,
      });
    } else if (bs.protocol === 'ARINC818') {
      decoded = encodeArinc818({
        objectId: built.objectId ?? 0x01, streamName: built.streamName || msg.name,
        resolution: built.resolution || '1280×1024 @ 60Hz', rateGbps: bs.rateGbps || 3.1875,
        frameSeq: (this.frameSeq + 1) & 0xFFFF, lineCount: built.lineCount || 1024,
      });
    }
    return decoded;
  }

  // Dry-run encode at load: returns wire time and stamps msg.canId (CAN arbitration order) for the scheduler.
  _dryRun(bs, msg) {
    const srcNode = this.nodeState.get(msg.src) || {};
    let wireUs = 100;
    try {
      const built = msg.build(this.plant, this);
      wireUs = this._encodeFrame(bs, msg, srcNode, built, false).wireUs || wireUs;
      if (bs.protocol === 'CAN11') msg.canId = built.id11 ?? 0x201;
      else if (bs.protocol === 'J1939') {
        msg.canId = (((built.priority ?? 3) & 7) << 26) | (((built.pgn ?? 0xF004) & 0x3FFFF) << 8) | ((built.sa ?? srcNode.sa ?? 0) & 0xFF);
      }
    } catch { /* keep the fallback wire time */ }
    return wireUs;
  }

  _transmitMessage(msg, spawnVisuals, isGatewayCopy = false, tsSec = this.simTime) {
    const bs = this.busState.get(msg.bus);
    const srcNode = this.nodeState.get(msg.src);
    if (!bs || !srcNode || !srcNode.powered || srcNode.shed || srcNode.isolated) return;
    if (msg.requiresRadar && !this.plant.radarOn) return;

    let busBlocked = false;
    let isFailover = false;
    let corruptError = false;
    let errReason = '';
    let canErrType = null;

    if (bs.protocol === '1553B' || bs.protocol === '1760E' || bs.protocol === 'STANAG3910') {
      if (!bs.channelAOk && !bs.channelBOk) {
        busBlocked = true; errReason = 'Dual Channel A+B open';
      } else if (!bs.channelAOk && bs.channelBOk) {
        bs.activeChannel = 'B'; isFailover = true;
      } else {
        bs.activeChannel = 'A';
      }
    } else if (bs.protocol === 'AS5643') {
      if (bs.loopCuts >= 2) {
        busBlocked = true; errReason = 'AS5643 loop split (2 cable cuts)';
      } else if (bs.loopCuts === 1) {
        bs.activeChannel = 'STBY'; isFailover = true;
      } else {
        bs.activeChannel = 'A';
      }
    } else if (bs.protocol === 'FC') {
      if (!bs.channelAOk && !bs.channelBOk) {
        busBlocked = true; errReason = 'Both ICP FC Switches offline';
      } else if (!bs.channelAOk && bs.channelBOk) {
        bs.activeChannel = 'SW-B'; isFailover = true;
      } else {
        bs.activeChannel = 'SW-A';
      }
    } else if (bs.protocol === 'J1939' || bs.protocol === 'CAN11') {
      if (bs.canMode === 'BUS-OFF') {
        busBlocked = true; errReason = 'CAN Bus-Off (TEC ≥ 256)';
      } else if (bs.shortCanH) {
        bs.tec = Math.min(256, bs.tec + 16);
        bs.rec = Math.min(128, bs.rec + 8);
        if (bs.tec >= 256) {
          bs.canMode = 'BUS-OFF';
          this._pushSystemLog('BUS-OFF', `${bs.name} entered BUS-OFF (TEC=${bs.tec}) due to CAN-H short to GND.`, true);
        } else if (bs.tec >= 128) {
          bs.canMode = 'ERROR-PASSIVE';
        }
        corruptError = true; canErrType = 'BIT';
        errReason = `CAN-H short (TEC=${bs.tec} ${bs.canMode})`;
      } else if (!bs.termAOk && ((bs.termFrames = (bs.termFrames || 0) + 1) % 3 === 0)) {
        bs.tec = Math.min(144, bs.tec + 8);
        corruptError = true; canErrType = 'CRC';
        errReason = `Missing 120Ω terminator reflection (CRC error, TEC=${bs.tec})`;
      } else {
        if (bs.tec > 0) bs.tec = Math.max(0, bs.tec - 1);
        if (bs.rec > 0) bs.rec = Math.max(0, bs.rec - 1);
        bs.canMode = bs.tec >= 128 ? 'ERROR-PASSIVE' : 'ERROR-ACTIVE';
      }
    } else if (bs.protocol === 'GBE') {
      if (bs.switchFailed) { busBlocked = true; errReason = 'GbE/VICTORY switch offline'; }
    } else if (bs.protocol === 'ARINC818') {
      if (bs.fiberCut) { busBlocked = true; errReason = 'Optical fiber link dark'; }
    }

    if (busBlocked) {
      bs.errCount++; srcNode.errCount++; return;
    }

    const built = msg.build(this.plant, this);
    const decoded = this._encodeFrame(bs, msg, srcNode, built, corruptError);

    const ok = decoded.ok && !corruptError;
    bs.txCount++;
    srcNode.txCount++;
    if (!ok) { bs.errCount++; srcNode.errCount++; }

    const activeDests = msg.dst.filter(id => {
      const dn = this.nodeState.get(id);
      return dn && dn.powered && !dn.shed;
    });

    // Optional signal delivery restriction: e.g. on Ford Ranger, cluster displays ONLY read HS-CAN3 forwarded copies!
    const deliverSignals = !msg.gatewayOnlySignals;
    if (ok && deliverSignals && built.signals && activeDests.length > 0) {
      for (const did of activeDests) {
        const dn = this.nodeState.get(did);
        dn.rxCount++;
        for (const [sigId, sigObj] of Object.entries(built.signals)) {
          const rec = {
            id: sigId, label: sigObj.label || sigId, value: sigObj.value,
            formatted: sigObj.formatted ?? String(sigObj.value), unit: sigObj.unit || '',
            busId: bs.id, protocol: bs.protocol, channel: bs.activeChannel,
            src: msg.src, ts: tsSec,
            staleMs: Math.max(600, (msg.periodMs || 150) * 4.5),
          };
          dn.rxSignals.set(sigId, rec);
          this.receivedSignals.set(sigId, rec);
        }
      }
    }

    const entry = {
      seq: ++this.frameSeq, ts: tsSec, busId: bs.id, protocol: bs.protocol,
      busChannel: bs.activeChannel, msgId: msg.id, msgName: msg.name,
      src: msg.src, dst: activeDests, ok, isError: !ok, isFailover, isGateway: isGatewayCopy,
      errReason, headerLabel: decoded.headerLabel,
      summary: ok ? (built.summary || msg.name) : errReason,
      decoded, signals: built.signals || {}, wireUs: decoded.wireUs,
    };
    this._recordLog(entry, bs, spawnVisuals);

    if (canErrType) {
      const errDecoded = encodeCanErrorFrame({ errorType: canErrType, passive: bs.tec >= 128 || bs.canMode === 'BUS-OFF', bitrate: bs.bitrate || 500_000 });
      this._recordLog({
        seq: ++this.frameSeq, ts: tsSec, busId: bs.id, protocol: bs.protocol, busChannel: bs.activeChannel,
        msgId: `${msg.id}_ERR`, msgName: `Error frame (${canErrType})`, src: msg.src, dst: ['ALL'],
        ok: false, isError: true, isCanError: true, isFailover: false, isGateway: isGatewayCopy,
        errReason, headerLabel: errDecoded.headerLabel,
        summary: `${errDecoded.passive ? 'Passive' : 'Active'} error flag after ${msg.name}: ${errReason}`,
        decoded: errDecoded, signals: {}, wireUs: errDecoded.wireUs,
      }, bs, spawnVisuals);
      bs.lastFrame = entry; // keep the decoder pointed at the data frame
    }

    // Gateway forwarding (Layer 1->3 GbE/FC OR Automotive GWM HS-CAN1->HS-CAN3)
    if (ok && msg.gatewayForward && !isGatewayCopy) {
      const gw = msg.gatewayForward;
      const gwNode = this.nodeState.get(gw.viaNode);
      const targetBus = this.busState.get(gw.toBus);
      if (gwNode && gwNode.powered && !gwNode.shed && targetBus && !targetBus.switchFailed) {
        this._transmitMessage({
          id: `${msg.id}_gw`,
          name: `GW→ ${msg.name}`,
          bus: gw.toBus,
          protocol: targetBus.protocol,
          src: gw.viaNode,
          dst: gw.toDst,
          periodMs: msg.periodMs,
          build: () => {
            if (targetBus.protocol === 'CAN11') {
              return {
                id11: built.id11 ?? 0x201,
                dataBytes: built.dataBytes || [0, 0, 0, 0, 0, 0, 0, 0],
                summary: `GWM←${bs.id}: ${built.summary || msg.name}`,
                signals: built.signals,
              };
            }
            if (targetBus.protocol === 'FC') {
              return {
                dId: 0x010900, sId: 0x010100, streamName: `ICP.GW.${msg.id}`,
                payloadText: JSON.stringify(Object.fromEntries(Object.entries(built.signals || {}).map(([k, v]) => [k, v.formatted ?? v.value]))),
                summary: `Bridged from ${bs.name}: ${built.summary || msg.name}`,
                signals: built.signals,
              };
            }
            return {
              vlan: 30, pcp: 4, service: `GW.${msg.id}`,
              payloadText: JSON.stringify(Object.fromEntries(Object.entries(built.signals || {}).map(([k, v]) => [k, v.formatted ?? v.value]))),
              summary: `Bridged from ${bs.name}: ${built.summary || msg.name}`,
              signals: built.signals,
            };
          },
        }, spawnVisuals, true, tsSec);
      }
    }
  }

  _recordLog(entry, bs, spawnVisuals) {
    bs.lastFrame = entry;
    this.log.unshift(entry);
    if (this.log.length > MAX_LOG) this.log.length = MAX_LOG;

    const hist = this.busHistory.get(bs.id);
    if (hist) {
      hist.push({
        ts: entry.ts, wireUs: entry.wireUs, ok: entry.ok,
        isFailover: entry.isFailover, isGateway: entry.isGateway, label: entry.msgName || entry.msgId,
      });
      if (hist.length > MAX_BUS_HISTORY) hist.shift();
    }

    if (spawnVisuals && this.activePackets.length < 44) {
      const dstList = entry.dst.length ? entry.dst : [entry.src];
      for (const dstId of dstList.slice(0, 2)) {
        if (dstId === 'ALL') continue;
        this.activePackets.push({
          id: `${entry.seq}-${dstId}`, busId: bs.id, protocol: bs.protocol,
          src: entry.src, dst: dstId, progress: 0,
          color: !entry.ok ? '#ef4444' : entry.isFailover ? '#fbbf24' : entry.isGateway ? '#38bdf8' : BUS_META[bs.protocol].color,
          isError: !entry.ok, isFailover: entry.isFailover, isGateway: entry.isGateway, frame: entry,
        });
      }
    }
  }

  getSignal(sigId) {
    const rec = this.receivedSignals.get(sigId);
    if (!rec) return { status: 'MISSING', ageMs: Infinity, formatted: '---', value: null, unit: '' };
    const ageMs = Math.max(0, (this.simTime - rec.ts) * 1000);
    const status = ageMs > rec.staleMs ? 'STALE' : 'OK';
    return { ...rec, ageMs, status };
  }
}
