// Caution / warning panel logic: turns bus state, signal freshness, scheduler stats and power
// telemetry into crew-alert style WARNING / CAUTION / ADVISORY items. Reads the engine; never mutates it.

export const DEFAULT_CRITICAL_SIGNALS = ['attitude', 'rpm', 'torque', 'speed'];
const LEVEL_RANK = { WARNING: 0, CAUTION: 1, ADVISORY: 2 };
const DUAL_CHANNEL = ['1553B', '1760E', 'STANAG3910', 'FC'];
const OVERRUN_WINDOW_SEC = 1;

// The engine's own staleness threshold for a message period (see BusSimEngine._transmitMessage).
const staleMsFor = (periodMs) => Math.max(600, (periodMs || 150) * 4.5);

// Signals this vehicle's messages carry, found by dry-running each message build (as the engine does
// at load). Cached per loaded config. Map id -> { label, busId, staleMs }.
const carriedCache = new WeakMap();
export function carriedSignals(sim) {
  const cfg = sim.config;
  if (!cfg) return new Map();
  let out = carriedCache.get(cfg);
  if (out) return out;
  out = new Map();
  for (const msg of cfg.messages) {
    let built;
    try { built = msg.build(sim.plant, sim); } catch { continue; }
    const busId = msg.gatewayOnlySignals && msg.gatewayForward ? msg.gatewayForward.toBus : msg.bus;
    for (const [id, s] of Object.entries(built?.signals || {})) {
      if (!out.has(id)) out.set(id, { label: s.label || id, busId, staleMs: staleMsFor(msg.periodMs) });
    }
  }
  carriedCache.set(cfg, out);
  return out;
}

// Health of one bus state object: failed (BUS-OFF, dual channel loss, split loop), running on its
// backup channel / healed loop, controlled by the backup BC, or silent with no BC in control.
export function busCondition(bs) {
  const failed = bs.canMode === 'BUS-OFF'
    || (bs.protocol === 'AS5643' && bs.loopCuts >= 2)
    || (DUAL_CHANNEL.includes(bs.protocol) && !bs.channelAOk && !bs.channelBOk);
  const onBackup = !failed && (
    (bs.protocol === 'AS5643' && bs.loopCuts === 1)
    || (DUAL_CHANNEL.includes(bs.protocol) && !bs.channelAOk && bs.channelBOk));
  const backupBc = !!bs.activeBc && !!bs.bcNode && bs.activeBc !== bs.bcNode;
  const silent = !!bs.bcFail && !bs.bcFail.tookOver;
  return { failed, onBackup, backupBc, silent };
}

// Per-sim overrun memory: { config, buses: Map<busId, { count, grewAt }> }.
const overrunMemo = new WeakMap();
function overrunsGrew(sim, busId, overruns) {
  let memo = overrunMemo.get(sim);
  if (!memo || memo.config !== sim.config) {
    memo = { config: sim.config, buses: new Map() };
    overrunMemo.set(sim, memo);
  }
  // first sight of a bus: overruns that happened before anyone looked are not news
  const rec = memo.buses.get(busId) || { count: overruns, grewAt: -Infinity };
  if (overruns > rec.count) rec.grewAt = sim.simTime;
  rec.count = overruns;
  memo.buses.set(busId, rec);
  return sim.simTime - rec.grewAt <= OVERRUN_WINDOW_SEC;
}

export function computeWarnings(sim) {
  if (!sim.config) return [];
  const out = [];
  const add = (level, text, source) => { if (!out.some(w => w.text === text)) out.push({ level, text, source }); };

  // Signals: critical ones lost (stale, or never arrived within their staleness window) are WARNINGs.
  const critical = sim.config.pack?.criticalSignals || DEFAULT_CRITICAL_SIGNALS;
  const carried = carriedSignals(sim);
  for (const id of critical) {
    const c = carried.get(id);
    if (!c) continue;                       // this vehicle has no such signal on any bus
    const s = sim.getSignal(id);
    const lost = s.status === 'STALE' || (s.status === 'MISSING' && sim.simTime * 1000 > c.staleMs);
    if (lost) add('WARNING', `${s.label || c.label} DATA LOST`, id);
  }
  for (const id of sim.receivedSignals.keys()) {
    if (critical.includes(id)) continue;
    const s = sim.getSignal(id);
    if (s.status === 'STALE') add('CAUTION', `${s.label} STALE`, id);
  }

  // Buses: physical state, controller, scheduler overruns.
  for (const bs of sim.busState.values()) {
    const c = busCondition(bs);
    if (c.failed) add('WARNING', `${bs.name} FAILED`, bs.id);
    if (c.silent) add('WARNING', `${bs.name} BC SILENT`, bs.id);
    if (c.onBackup) add('CAUTION', `${bs.name} ON BACKUP`, bs.id);
    if (c.backupBc) add('CAUTION', `${bs.name} BACKUP BC`, bs.id);
    const t = sim.getBusTiming(bs.id);
    if (t && overrunsGrew(sim, bs.id, t.overruns)) add('ADVISORY', `${bs.name} FRAME OVERRUN`, bs.id);
  }

  if (sim.getPowerTelemetry().shedding) add('CAUTION', 'LOAD SHED', 'power');

  return out.sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]);   // stable: keeps rule order within a level
}
