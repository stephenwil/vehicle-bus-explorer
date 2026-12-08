// Pluggable Vehicle Pack Registry
// Any vehicle (military aircraft, armored vehicle, Eurofighter, F-35, Ford Ranger, etc.)
// registers here with a uniform declarative contract so the shared shell needs zero changes.

const PACKS = new Map();

export function registerVehiclePack(pack) {
  const required = ['id', 'name', 'domain', 'variants', 'nodes', 'buses', 'messages', 'controls', 'faults', 'scenarios'];
  for (const k of required) {
    if (!(k in pack)) throw new Error(`Vehicle pack "${pack?.id || '?'}" missing required key: ${k}`);
  }
  PACKS.set(pack.id, pack);
  return pack;
}

export function getVehiclePack(id) {
  return PACKS.get(id) || PACKS.values().next().value;
}

export function listVehiclePacks() {
  return Array.from(PACKS.values());
}

export function resolveVariantConfig(pack, variantId) {
  const variant = pack.variants.find(v => v.id === variantId) || pack.variants[0];
  const addedNodes = variant.addNodes || [];
  const removedNodes = new Set(variant.removeNodes || []);
  const nodes = [
    ...pack.nodes.filter(n => !removedNodes.has(n.id)),
    ...addedNodes,
  ];
  const nodeIds = new Set(nodes.map(n => n.id));

  const addedBuses = variant.addBuses || [];
  const buses = [...pack.buses, ...addedBuses];
  const busIds = new Set(buses.map(b => b.id));

  const addedMessages = variant.addMessages || [];
  const messages = [...pack.messages, ...addedMessages].filter(
    m => busIds.has(m.bus) && nodeIds.has(m.src) && m.dst.some(d => nodeIds.has(d))
  );

  const power = {
    ...pack.power,
    ...(variant.powerOverride || {}),
  };

  return {
    pack,
    variant,
    nodes,
    buses,
    messages,
    power,
    faults: pack.faults || [],
    scenarios: pack.scenarios || [],
  };
}
