// Registers all 9 military vehicle packs into the shared registry.
// Future packs (Eurofighter Typhoon, F-35 Lightning II, Ford Ranger, etc.)
// simply add one import line here and register via registerVehiclePack().

import './air_packs.js';
import './ground_packs.js';
import './companion_packs.js';

export { getVehiclePack, listVehiclePacks, resolveVariantConfig } from '../core/pack_registry.js';
