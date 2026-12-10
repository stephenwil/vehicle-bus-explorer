// Fault catalog: which faults a vehicle configuration offers, and what each fault id targets.
// Pure module (no engine or DOM access). The engine applies the effects; this module only names them.
//
// Generated ids are `<kind>:<busId>` or `<kind>:<nodeId>`. Legacy pack ids (cut_1553_a, ...) expand onto
// every bus of the matching protocol, so a vehicle with two 1553B buses loses Bus A on both. Exception
// (ruling R10): legacy can_short / can_term hit only the vehicle's first CAN bus, as the pack scenarios
// describe (e.g. Ranger "Short HS-CAN1 … MS-CAN stays unaffected").

export const FAMILY_1553 = ['1553B', '1760E', 'STANAG3910'];
export const CAN_PROTOCOLS = ['J1939', 'CAN11'];

export const BC_TAKEOVER_MINORS = 3;   // minor frames a bus stays silent before a backup BC takes over
export const TERM_EVERY = 4;           // missing 1553 terminator: 1 in 4 transactions gets a parity error
export const NOISE_EVERY = 10;         // noise: 1 in 10 transactions gets a bit error

// Bus-targeted kinds and the protocols they apply to
const BUS_KINDS = {
  cut_a: FAMILY_1553,
  cut_b: FAMILY_1553,
  term: FAMILY_1553,
  noise: [...FAMILY_1553, ...CAN_PROTOCOLS, 'ARINC429'],
  bc_fail: FAMILY_1553,
  can_short: CAN_PROTOCOLS,
  can_term: CAN_PROTOCOLS,
};
const NODE_KINDS = ['no_resp', 'stub', 'gateway_fail', 'power_off'];

// Legacy (pack-level) ids → [kind, protocols, firstOnly?]. Kinds not in BUS_KINDS are engine-internal effects.
const LEGACY = {
  cut_1553_a: [['cut_a', ['1553B']]],
  cut_1553_b: [['cut_b', ['1553B']]],
  cut_efabus_a: [['cut_a', ['STANAG3910']]],
  cut_efabus_b: [['cut_b', ['STANAG3910']]],
  stores_cut: [['cut_a', ['1760E']], ['cut_b', ['1760E']]],
  fc_sw_a: [['cut_a', ['FC']]],
  fc_sw_b: [['cut_b', ['FC']]],
  as5643_cut1: [['loop_cut', ['AS5643']]],
  as5643_cut2: [['loop_cut', ['AS5643']]],
  can_short: [['can_short', CAN_PROTOCOLS, true]],
  can_term: [['can_term', CAN_PROTOCOLS, true]],
  gbe_switch: [['switch_fail', ['GBE']]],
  fiber_cut: [['fiber_cut', ['ARINC818']]],
};

const busHasNode = (bus, node) => (bus.nodes || []).includes(node.id) || node.primaryBus === bus.id;

// The bus's (primary) Bus Controller: a controller whose primary bus this is, else any controller on it.
export function busControllerOf(bus, nodes) {
  const onBus = nodes.filter(n => n.isController && busHasNode(bus, n));
  return (onBus.find(n => n.primaryBus === bus.id) || onBus[0] || null)?.id ?? null;
}

export function parseFaultId(id) {
  const k = id.indexOf(':');
  return k < 0 ? { kind: id, target: null } : { kind: id.slice(0, k), target: id.slice(k + 1) };
}

export function isBusKind(kind) { return kind in BUS_KINDS; }
export function isNodeKind(kind) { return NODE_KINDS.includes(kind); }

export function buildFaultCatalog(config) {
  const packFaults = (config.pack?.faults ?? config.faults ?? []).map(f => ({ ...f, group: 'Vehicle' }));
  const nodes = config.nodes || [];
  const nodeName = (id) => { const n = nodes.find(x => x.id === id); return n?.short || n?.name || id; };
  const out = [...packFaults];

  for (const bus of config.buses || []) {
    const p = bus.protocol, group = bus.name || bus.id, cat = `Layer ${bus.layer ?? '?'}`;
    const add = (kind, label, effect) => {
      if (BUS_KINDS[kind].includes(p)) out.push({ id: `${kind}:${bus.id}`, label, cat, group, effect, bus: bus.id });
    };
    add('cut_a', 'Cut Bus A', `${bus.name}: Bus A open. Traffic fails over to Bus B.`);
    add('cut_b', 'Cut Bus B', `${bus.name}: Bus B open. Cut Bus A as well and every transaction fails.`);
    add('term', 'Missing terminator', `${bus.name}: reflections on the active channel give 1 in ${TERM_EVERY} transactions a parity error.`);
    add('noise', 'Noise burst', p === 'ARINC429'
      ? `${bus.name}: 1 in ${NOISE_EVERY} words arrives with a parity error.`
      : `${bus.name}: 1 in ${NOISE_EVERY} transactions gets a bit error.`);
    if (BUS_KINDS.bc_fail.includes(p)) {
      const backup = bus.backupBc ? nodeName(bus.backupBc) : null;
      add('bc_fail', 'Bus Controller failure', `${bus.name}: the BC function of ${nodeName(busControllerOf(bus, nodes))} stops. Bus silent for ${BC_TAKEOVER_MINORS} minor frames, then ${backup ? `backup BC ${backup} takes control; the old BC's computer still answers as an RT, so its own data flows again once the backup polls it` : 'it stays silent (no backup BC)'}.`);
    }
    add('can_short', 'CAN-H short to GND', `${bus.name}: TEC +16 per frame → Error-Passive (128) → Bus-Off (256).`);
    add('can_term', 'Remove 120Ω terminator', `${bus.name}: reflections give 1 in 3 frames a CRC error.`);
  }

  const busCtrl = new Map((config.buses || []).map(b => [b.id, busControllerOf(b, nodes)]));
  const gateways = new Set((config.messages || []).map(m => m.gatewayForward?.viaNode).filter(Boolean));
  for (const n of nodes) {
    const nm = n.short || n.name || n.id, cat = `Layer ${n.layer ?? '?'}`, group = 'Nodes';
    const rtBuses = (config.buses || []).filter(b => FAMILY_1553.includes(b.protocol) && busHasNode(b, n) && busCtrl.get(b.id) !== n.id);
    if (n.rt !== undefined && rtBuses.length) {
      out.push({ id: `no_resp:${n.id}`, label: `${nm}: no response`, cat, group, node: n.id,
        effect: `RT ${n.rt} stops answering. The BC retries once on the other bus, then marks the message failed; its data go STALE.` });
    }
    out.push({ id: `stub:${n.id}`, label: `${nm}: stub open`, cat, group, node: n.id,
      effect: `${nm}'s stub is open on both channels: only this LRU drops off the bus.` });
    if (gateways.has(n.id)) {
      out.push({ id: `gateway_fail:${n.id}`, label: `${nm}: gateway failure`, cat, group, node: n.id,
        effect: `${nm} stops forwarding: the source bus runs on, forwarded copies stop and their readers go STALE.` });
    }
  }
  return out;
}

// Is this id something toggleFault may accept for this configuration?
export function isValidFaultId(id, config, catalog) {
  const { kind, target } = parseFaultId(id);
  if (target === null) {
    // a pack's own ids (gwm_fail, babbler, gen_fail, ...) stay valid; a legacy bus id is only valid when the
    // vehicle has a bus of its protocol (cut_1553_a on a CAN-only vehicle is a no-op)
    if (!LEGACY[id] || catalog.some(f => f.id === id)) return true;
    return LEGACY[id].some(([, protos]) => (config.buses || []).some(b => protos.includes(b.protocol)));
  }
  if (kind === 'power_off') return (config.nodes || []).some(n => n.id === target);
  return catalog.some(f => f.id === id);
}

// Expand the active fault ids into [kind, targetId] pairs (bus ids for bus kinds, node ids for node kinds).
export function resolveFaultTargets(activeFaults, config) {
  const out = [];
  for (const id of activeFaults) {
    const { kind, target } = parseFaultId(id);
    if (target !== null) { out.push([kind, target]); continue; }
    for (const [k, protos, firstOnly] of LEGACY[id] || []) {
      const buses = (config.buses || []).filter(b => protos.includes(b.protocol));
      for (const b of firstOnly ? buses.slice(0, 1) : buses) out.push([k, b.id]);
    }
  }
  return out;
}
