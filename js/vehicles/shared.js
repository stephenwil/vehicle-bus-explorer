// Shared helpers for Vehicle Pack definitions (controls, faults, scenarios, signal packing)

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function packU16(v, scale = 1, offset = 0) {
  return clamp(Math.round((v + offset) * scale), 0, 0xFFFF);
}

export function packJ1939Rpm(rpm, torquePct, tempC = 88) {
  // SAE J1939 PGN 0xF004 (EEC1): Byte 2 = Torque (+125 offset), Bytes 3-4 = RPM (0.125 rpm/bit)
  const rawRpm = clamp(Math.round(rpm / 0.125), 0, 0xFFFF);
  const rawTrq = clamp(Math.round(torquePct + 125), 0, 250);
  return [0xF0, rawTrq, rawTrq, rawRpm & 0xFF, (rawRpm >> 8) & 0xFF, 0x00, clamp(Math.round(tempC + 40), 0, 255), 0xFF];
}

export function packJ1939Speed(kph, steerDeg, gear = 4) {
  // SAE J1939 PGN 0xFEF1 (CCVS): Bytes 1-2 = Wheel-based speed (1/256 km/h per bit)
  const rawSpd = clamp(Math.round(kph * 256), 0, 0xFFFF);
  const rawStr = clamp(Math.round((steerDeg + 45) * 2), 0, 255);
  return [0x01, rawSpd & 0xFF, (rawSpd >> 8) & 0xFF, gear & 0xFF, rawStr, 0x10, 0x00, 0xFF];
}

export function makeStandardAirControls() {
  return [
    { key: 'throttle', label: 'Engine Throttle / Power', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'collective', label: 'Collective / Climb Power', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'pitch', label: 'Pitch Attitude', type: 'range', min: -15, max: 15, step: 1, unit: '°' },
    { key: 'roll', label: 'Roll / Bank', type: 'range', min: -30, max: 30, step: 1, unit: '°' },
    { key: 'radarOn', label: 'EO/IR & Radar Sensors', type: 'toggle' },
    { key: 'masterArm', label: 'Master Arm (1760 Interlock)', type: 'toggle' },
    { key: 'apuOn', label: 'APU Emergency Power', type: 'toggle' },
    { key: 'running', label: 'Engines Running', type: 'toggle' },
  ];
}

export function makeStandardGroundControls({ hasTurret = true, hasAps = false } = {}) {
  const c = [
    { key: 'throttle', label: 'Accelerator / Drive Power', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'steer', label: 'Steering Angle', type: 'range', min: -35, max: 35, step: 1, unit: '°' },
  ];
  if (hasTurret) {
    c.push({ key: 'turretAz', label: 'Turret Azimuth', type: 'range', min: -180, max: 180, step: 2, unit: '°' });
    c.push({ key: 'gunElev', label: 'Gun Elevation', type: 'range', min: -8, max: 35, step: 1, unit: '°' });
  }
  c.push(
    { key: 'radarOn', label: 'FLIR / DVE / Radar Optical', type: 'toggle' },
    { key: 'masterArm', label: 'Weapons Master Arm', type: 'toggle' },
    { key: 'apuOn', label: 'Silent APU / Aux Gen', type: 'toggle' },
    { key: 'running', label: 'Engine Running', type: 'toggle' },
  );
  if (hasAps) {
    c.splice(5, 0, { key: 'apsArmed', label: 'Active Protection (APS)', type: 'toggle' });
  }
  return c;
}

export function makeCommonFaults({ has1553 = true, hasCan = false, hasGbe = true, has818 = true, has1760 = false } = {}) {
  const f = [];
  if (has1553) {
    f.push(
      { id: 'cut_1553_a', label: 'Cut 1553B Bus A', cat: 'Layer 1', effect: 'Bus A open — instant automatic failover to redundant Bus B.' },
      { id: 'cut_1553_b', label: 'Cut 1553B Bus B', cat: 'Layer 1', effect: 'Redundant Bus B open (combine with Bus A cut for total Layer 1 loss → STALE).' },
    );
  }
  if (hasCan) {
    f.push(
      { id: 'can_short', label: 'CAN-H Short to GND', cat: 'Layer 1', effect: 'Drives J1939 TEC +16/frame → Error-Passive (128) → Bus-Off (256).' },
      { id: 'can_term', label: 'Remove 120Ω Terminator', cat: 'Layer 1', effect: 'Signal reflections cause periodic CRC-15 errors and elevated TEC.' },
    );
  }
  if (hasGbe) {
    f.push({ id: 'gbe_switch', label: 'GbE / VICTORY Switch Fail', cat: 'Layer 3', effect: 'Layer 3 C4ISR drops offline; Layer 1 safety-critical bus stays 100% isolated.' });
  }
  if (has818) {
    f.push({ id: 'fiber_cut', label: 'Cut ARINC 818 Fiber', cat: 'Layer 2', effect: 'High-rate EO/IR & radar video link goes dark; flight/drive control unaffected.' });
  }
  if (has1760) {
    f.push({ id: 'stores_cut', label: '1760E Stores Bus Fault', cat: 'Layer 2', effect: 'Weapons umbilical open; stores status goes STALE.' });
  }
  f.push(
    { id: 'babbler', label: 'Inject Babbling Node', cat: 'Isolation', effect: 'Rogue LRU transmits out-of-slot until Bus Controller/Switch isolates it.' },
    { id: 'gen_fail', label: 'Main Generator Failure', cat: 'Power', effect: 'Triggers MIL-STD-704/1275 load shedding of Layer 2/3 until APU is enabled.' },
  );
  return f;
}

// ── Scenario evidence helpers (Typhoon / UH-60 bus-teaching scenarios) ───────
// Bus-load: the peak load and minor-frame count when the spare-time dump was queued, so the step can
// wait for frames to close after it and check that the peak really rose above the periodic schedule.
const dumpMark = new Map();
export function markDump(sim, busId) {
  const t = sim.getBusTiming(busId);
  dumpMark.set(busId, { peak: t.peakLoadPct, frameIdx: t.frameIdx });
}
export function dumpDrained(sim, busId, msgId) {
  const t = sim.getBusTiming(busId), m = dumpMark.get(busId);
  return !!m && t.spareQueued === 0 && sim.log.some(f => f.msgId === msgId) && t.frameIdx >= m.frameIdx + 3;
}
export function dumpPeakRose(sim, busId, byPct = 10) {
  const m = dumpMark.get(busId);
  return !!m && sim.getBusTiming(busId).peakLoadPct > m.peak + byPct;
}

// BC takeover: the bus is still silent and its last closed minor frame began after the BC failed,
// so the frame timeline shows an empty (missed) minor frame.
export function silentFrameShown(sim, busId) {
  const bs = sim.busState.get(busId), t = sim.getBusTiming(busId);
  return !!bs?.bcFail && !bs.bcFail.tookOver && t.current.length === 0
    && (t.frameIdx - 1) * t.frameUs / 1e6 >= bs.bcFail.atSec - 1e-9;
}
// Step the (paused) sim minor frame by minor frame until a missed frame has closed; stops before the takeover.
export function showSilentFrame(sim, busId) {
  for (let i = 0; i < 4 && !silentFrameShown(sim, busId); i++) sim.stepOneFrame();
}
