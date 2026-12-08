// Ground Platform Vehicle Packs: HMMWV, M113 / AMPV, Stryker 8x8, M2 Bradley / MLRS, M1 Abrams
// Coordinates in vehicle-local meters: +X = Front/Bow, +Y = Up, +Z = Right/Starboard.

import { registerVehiclePack } from '../core/pack_registry.js';
import { packU16, packJ1939Rpm, packJ1939Speed, makeStandardGroundControls, makeCommonFaults } from './shared.js';

// ── 5. HMMWV (HUMVEE) ────────────────────────────────────────────────────────
registerVehiclePack({
  id: 'hmmwv',
  name: 'HMMWV (Humvee)',
  shortName: 'HMMWV',
  domain: 'ground',
  category: 'Light Tactical Utility 4×4',
  modelType: 'hmmwv',
  maxKph: 113,
  defaultStores: 4,
  architecture: 'SAE J1939 Automotive CAN + Add-On MIL-STD-1553B CROWS / VICTORY GbE + 400A Dual-Voltage Rail',
  datalinks: ['JBCP / Blue Force Tracker', 'SINCGARS VHF', 'PRC-117G / MUOS', 'FAAD C2 (M1097 Avenger)'],
  power: { standard: 'MIL-STD-1275E', railLabel: '24V DC Regulated · 400A Dual-Voltage Alt (11.2 kW)', unit: 'A', capacity: 400, baseLoad: 95, radarDraw: 45 },
  variants: [
    { id: 'm1151_crows', name: 'M1151A1 Up-Armored + CROWS II', role: 'Armored Patrol / RWS', deltaNote: '400A alternator, J1939 drivetrain CAN, 1553B CROWS II stabilized turret, VICTORY JBCP & CREW jammer.' },
    {
      id: 'm998_base', name: 'M998 Baseline Utility', role: 'Unarmored Cargo / Troop',
      deltaNote: 'Strips CROWS turret, ARINC 818 thermal link, and drops alternator back to baseline 200A (5.6 kW) rail.',
      powerOverride: { capacity: 200, baseLoad: 65, radarDraw: 10 },
      removeNodes: ['crows', 'thermal'],
    },
    {
      id: 'm1097_avenger', name: 'M1097 Avenger SHORAD', role: 'Short-Range Air Defense',
      deltaNote: 'Replaces CROWS with 8× FIM-92 Stinger + FLIR turret fed by FAAD C2 air-track GbE and MIL-STD-1760E launcher bus.',
      powerOverride: { capacity: 450, baseLoad: 120, radarDraw: 65 },
      addNodes: [{ id: 'stinger', name: 'Avenger 8× Stinger 1760E Pod', short: 'Stinger Pod', layer: 2, primaryBus: 'b1760_avg', pos: [-0.8, 1.35, 0.0], rt: 12, powerDraw: 55, prov: 'pub', role: 'Dual 4-round FIM-92 Stinger pods cued by FAAD C2 Sentinel radar.' }],
      addBuses: [{ id: 'b1760_avg', name: 'Avenger Stinger 1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['crows', 'stinger'] }],
      addMessages: [{
        id: 'avg_stinger', name: 'FIM-92 Seeker Cue / Lock', bus: 'b1760_avg', src: 'crows', dst: ['stinger'], periodMs: 220,
        build: (pl) => ({
          station: 12, sa: 6, storeType: 'FIM-92K Stinger',
          headerWord: pl.masterArm ? 0x59FF : 0x5900,
          payloadWords: [pl.storesRemaining, packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20)],
          summary: `Stinger ×${pl.storesRemaining} · Az ${pl.turretAz}° El ${pl.gunElev}° · ${pl.masterArm ? 'UNCAGED' : 'SAFE'}`,
          signals: { stores: { label: 'Stinger Pods', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× FIM-92 (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
        }),
      }],
    },
    { id: 'm1152_shelter', name: 'M1152A1 Comms Shelter', role: 'Mobile C2 / SATCOM Node', deltaNote: 'Adds expanded VICTORY/SDR rack drawing from high-output alternator.' },
  ],
  nodes: [
    { id: 'ecu', name: '6.5L Turbo Diesel ECU & TCM', short: 'Diesel ECU', layer: 1, isController: true, primaryBus: 'can_j1939', pos: [1.55, 0.25, 0.0], sa: 0x00, powerDraw: 25, prov: 'pub', role: 'Optimizer 6500 engine + 4L80E transmission on 500 kbps SAE J1939 CAN.' },
    { id: 'abs', name: 'ABS / CTIS Wheel-Speed ECU', short: 'ABS / CTIS', layer: 1, primaryBus: 'can_j1939', pos: [-1.1, -0.2, 0.0], sa: 0x0B, powerDraw: 18, prov: 'pub', role: 'Wheel speed sensors, anti-lock braking, and central tire inflation health.' },
    { id: 'crows', name: 'M153 CROWS II Fire Control', short: 'CROWS FCS', layer: 1, primaryBus: 'b1553_rws', pos: [-0.25, 1.35, 0.0], rt: 4, powerDraw: 48, prov: 'pub', role: 'Stabilized roof remote weapon station controlled over MIL-STD-1553B.' },
    { id: 'thermal', name: 'CROWS Thermal / LRF Camera', short: 'RWS FLIR', layer: 2, primaryBus: 'a818_rws', pos: [-0.15, 1.55, 0.35], powerDraw: 32, prov: 'pub', role: 'Uncooled thermal + day camera streaming low-latency video to gunner screen.' },
    { id: 'jbcp', name: 'VICTORY / JBCP + CREW Hub', short: 'JBCP / VDB', layer: 3, primaryBus: 'gbe_vdb', pos: [0.35, 0.55, 0.35], powerDraw: 55, prov: 'pub', role: 'In-vehicle GbE switch hosting Blue Force Tracker, Shared PNT, and CREW jammer.' },
    { id: 'pdu', name: 'Smart 24V PDU & CAN Gateway', short: 'Smart PDU', layer: 1, primaryBus: 'can_j1939', pos: [0.25, 0.1, -0.45], sa: 0x21, powerDraw: 20, prov: 'mod', role: 'MIL-STD-1275 power distribution + J1939-to-VICTORY telemetry gateway.' },
  ],
  buses: [
    { id: 'can_j1939', name: 'Drivetrain SAE J1939 CAN', protocol: 'J1939', layer: 1, redundant: false, nodes: ['ecu', 'abs', 'pdu'] },
    { id: 'b1553_rws', name: 'CROWS II MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['pdu', 'crows'] },
    { id: 'gbe_vdb', name: 'VICTORY / JBCP GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['pdu', 'jbcp', 'crows'] },
    { id: 'a818_rws', name: 'CROWS Optical Video', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 1.6, nodes: ['thermal', 'jbcp'] },
  ],
  messages: [
    {
      id: 'hm_eec1', name: 'EEC1 Engine RPM / Torque', bus: 'can_j1939', src: 'ecu', dst: ['pdu', 'abs'], periodMs: 95,
      gatewayForward: { viaNode: 'pdu', toBus: 'gbe_vdb', toDst: ['jbcp'] },
      build: (pl) => ({
        priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: packJ1939Rpm(pl.engineRpm, pl.torquePct),
        summary: `RPM ${Math.round(pl.engineRpm)} · Torque ${pl.torquePct.toFixed(0)}% · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          rpm: { label: 'Engine RPM (PGN F004)', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
          torque: { label: 'Engine Torque', value: pl.torquePct, formatted: `${pl.torquePct.toFixed(0)}%`, unit: '%' },
          fuel: { label: 'Diesel Fuel', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'hm_ccvs', name: 'CCVS Wheel Speed / Steer', bus: 'can_j1939', src: 'abs', dst: ['pdu', 'ecu'], periodMs: 120,
      build: (pl) => ({
        priority: 6, pgn: 0xFEF1, sa: 0x0B, dataBytes: packJ1939Speed(pl.speedKph, pl.steer),
        summary: `Speed ${Math.round(pl.speedKph)} km/h · Steer ${pl.steer}° · 4WD Locked`,
        signals: {
          speed: { label: 'Vehicle Speed (FEF1)', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
          hdg: { label: 'Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'hm_crows', name: 'CROWS II Gimbal Stab', bus: 'b1553_rws', src: 'pdu', dst: ['crows'], periodMs: 140,
      build: (pl) => ({
        rt: 4, tr: 0, sa: 2, dataWords: [packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20), pl.masterArm ? 0x0101 : 0x0000],
        summary: `RWS Az ${pl.turretAz}° El ${pl.gunElev}° · ${pl.masterArm ? 'ARMED' : 'SAFE'}`,
        signals: { turret: { label: 'CROWS Az/El', value: pl.turretAz, formatted: `AZ ${pl.turretAz}° EL ${pl.gunElev}°`, unit: '' } },
      }),
    },
    {
      id: 'hm_flir', name: 'CROWS Thermal Sight Feed', bus: 'a818_rws', src: 'thermal', dst: ['jbcp'], periodMs: 170, requiresRadar: true,
      build: () => ({
        objectId: 0x02, streamName: 'CROWS Thermal', resolution: '640×480 @ 60Hz',
        summary: '1.6 Gbps Low-Latency RWS Sight Video',
        signals: { flir: { label: 'RWS Thermal', value: 'OK', formatted: '60Hz VIDEO OK', unit: '' } },
      }),
    },
    {
      id: 'hm_jbcp', name: 'JBCP Blue Force Position', bus: 'gbe_vdb', src: 'jbcp', dst: ['pdu'], periodMs: 280,
      build: (pl) => ({
        vlan: 12, pcp: 5, service: 'VICTORY.SharedPNT',
        summary: `BFT Grid Sync · CREW Jammer Active · HDG ${Math.round(pl.headingDeg)}°`,
        signals: { datalink: { label: 'JBCP / CREW', value: 'OK', formatted: 'BFT + CREW ACTIVE', unit: '' } },
      }),
    },
  ],
  controls: makeStandardGroundControls({ hasTurret: true }),
  faults: makeCommonFaults({ has1553: true, hasCan: true, hasGbe: true, has818: true, has1760: false }),
  scenarios: [
    {
      id: 'hm_can_busoff',
      name: 'SAE J1939 CAN-H Short → TEC Climb → Bus-Off',
      summary: 'Watch ISO 11898 fault confinement live: short CAN-H to ground, watch TEC climb past 128 (Error-Passive) to 256 (Bus-Off), and see speed/RPM turn STALE.',
      steps: [
        { title: 'Inspect Healthy J1939 CAN Bit Stream', text: 'Click any green J1939 PGN 0xF004 row in the Bus Log (or Decoder) to inspect its 29-bit extended ID, real CRC-15, and ISO 11898 stuff bits.', tab: 'decoder', action: (s) => s.repairAllFaults() },
        { title: 'Short CAN-H to Ground', text: 'Watch Wire & Timing: the differential CAN-H waveform collapses to 0V, TEC climbs +16 per failed frame → ERROR-PASSIVE → BUS-OFF (256), while isolated CROWS 1553B keeps working!', tab: 'wire', action: (s) => s.toggleFault('can_short', true) },
        { title: 'Check Crew Display STALE Flags', text: 'Because J1939 is in BUS-OFF, Engine RPM and Speed immediately flag STALE on the Crew Display.', tab: 'display', action: () => {} },
        { title: 'Repair Short & Recover CAN', text: 'Short cleared — TEC resets to 0 (ERROR-ACTIVE) and drivetrain telemetry returns immediately.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});

// ── 6. M113 / AMPV FAMILY ────────────────────────────────────────────────────
registerVehiclePack({
  id: 'm113',
  name: 'M113 APC / AMPV Family',
  shortName: 'M113/AMPV',
  domain: 'ground',
  category: 'Tracked APC / Mission Carrier',
  modelType: 'm113',
  maxKph: 66,
  defaultStores: 0,
  architecture: 'Legacy M113A3 Analog→J1939 Evolution to AMPV Full CMOSS 3U OpenVPX + VICTORY GbE + 360° DVE',
  datalinks: ['JBCP / BFT', 'AFATDS Digital Fires (M1064A3)', 'SINCGARS / HMS Manpack', 'CMOSS Assured PNT'],
  power: { standard: 'MIL-STD-1275E', railLabel: '24V DC · 400A AMPV Gen (200A on M113A3)', unit: 'A', capacity: 400, baseLoad: 105, radarDraw: 55 },
  variants: [
    { id: 'ampv_m1283', name: 'AMPV M1283 General Purpose', role: 'Modern M113 Replacement (CMOSS)', deltaNote: 'Full CMOSS 3U OpenVPX chassis, VICTORY GbE backbone, J1939 smart PDU, 360° DVE optical cameras, 400A power.' },
    { id: 'm113a3', name: 'M113A3 RISE Baseline', role: 'Classic Tracked APC', deltaNote: '200A baseline 24V rail, strips CMOSS OpenVPX & 360° DVE leaving drivetrain + legacy radio.', powerOverride: { capacity: 200, baseLoad: 72, radarDraw: 10 }, removeNodes: ['dve'] },
    {
      id: 'm1064a3', name: 'M1064A3 120mm Mortar Carrier', role: 'Digital Indirect Fires',
      deltaNote: 'Adds M95 MFCS (Mortar Fire Control System) on 1553B linked to AFATDS digital fires over VICTORY.',
      addNodes: [{ id: 'mfcs', name: 'M95 MFCS Mortar Fire Control', short: 'M95 MFCS', layer: 1, primaryBus: 'b1553_fcs', pos: [-0.8, 0.85, 0.0], rt: 7, powerDraw: 35, prov: 'pub', role: 'Automated ballistic computer & pointing device for M121 120mm mortar.' }],
    },
    { id: 'm577a3', name: 'M577A3 Tactical Command Post', role: 'Mobile TOC / C2', deltaNote: 'High-roof command module with expanded C4ISR GbE switch & 5 kW APU.' },
  ],
  nodes: [
    { id: 'ecu', name: '6V53T / Cummins Engine & X200', short: 'Powerpack', layer: 1, isController: true, primaryBus: 'can_j1939', pos: [1.5, 0.05, 0.55], sa: 0x00, powerDraw: 28, prov: 'pub', role: 'Tracked powerpack & cross-drive steering transmission on J1939 CAN.' },
    { id: 'pdu', name: 'Smart PDU & Chassis Gateway', short: 'Smart PDU', layer: 1, primaryBus: 'can_j1939', pos: [0.8, -0.1, -0.55], sa: 0x21, powerDraw: 22, prov: 'pub', role: 'Bridges J1939 hull health onto the VICTORY / CMOSS backbone.' },
    { id: 'cmoss', name: 'CMOSS 3U OpenVPX SOSA Chassis', short: 'CMOSS 3U', layer: 3, primaryBus: 'gbe_cmoss', pos: [-0.5, 0.45, -0.5], powerDraw: 75, prov: 'pub', role: 'Modular Open Systems chassis hosting Assured PNT, SDR radios, EW & JBCP.' },
    { id: 'rws', name: 'M153 CROWS / Commander Turret', short: 'Cmd Turret', layer: 1, primaryBus: 'b1553_fcs', pos: [0.2, 1.35, 0.0], rt: 4, powerDraw: 42, prov: 'pub', role: 'Stabilized commander weapon station on MIL-STD-1553B.' },
    { id: 'dve', name: '360° Driver Vision Enhancer', short: '360° DVE', layer: 2, primaryBus: 'a818_dve', pos: [1.85, 0.65, -0.4], powerDraw: 38, prov: 'pub', role: 'Closed-hatch thermal/day perimeter camera ring over optical fiber.' },
  ],
  buses: [
    { id: 'can_j1939', name: 'Hull Powerpack SAE J1939', protocol: 'J1939', layer: 1, redundant: false, nodes: ['ecu', 'pdu'] },
    { id: 'b1553_fcs', name: 'Turret / MFCS MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['pdu', 'rws'] },
    { id: 'gbe_cmoss', name: 'CMOSS / VICTORY GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 10, nodes: ['pdu', 'cmoss', 'rws'] },
    { id: 'a818_dve', name: '360° DVE Optical Video', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['dve', 'cmoss'] },
  ],
  messages: [
    {
      id: 'm113_eng', name: 'Powerpack RPM / Track Speed', bus: 'can_j1939', src: 'ecu', dst: ['pdu'], periodMs: 105,
      gatewayForward: { viaNode: 'pdu', toBus: 'gbe_cmoss', toDst: ['cmoss'] },
      build: (pl) => ({
        priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: packJ1939Rpm(pl.engineRpm, pl.torquePct),
        summary: `RPM ${Math.round(pl.engineRpm)} · Speed ${Math.round(pl.speedKph)} km/h · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          rpm: { label: 'Engine RPM', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
          speed: { label: 'Track Speed', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
          fuel: { label: 'Fuel Level', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'm113_turret', name: 'Turret / MFCS Pointing', bus: 'b1553_fcs', src: 'pdu', dst: ['rws'], periodMs: 140,
      build: (pl) => ({
        rt: 4, tr: 0, sa: 2, dataWords: [packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20)],
        summary: `Az ${pl.turretAz}° El ${pl.gunElev}° · Stabilized`,
        signals: { turret: { label: 'Turret Az/El', value: pl.turretAz, formatted: `AZ ${pl.turretAz}° EL ${pl.gunElev}°`, unit: '' } },
      }),
    },
    {
      id: 'm113_cmoss', name: 'CMOSS Assured PNT / JBCP', bus: 'gbe_cmoss', src: 'cmoss', dst: ['pdu', 'rws'], periodMs: 210,
      build: (pl) => ({
        vlan: 20, pcp: 6, service: 'CMOSS.MAPS.AssuredPNT',
        summary: `M-Code + Anti-Jam PNT · HDG ${Math.round(pl.headingDeg)}°`,
        signals: {
          hdg: { label: 'Assured PNT Hdg', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          datalink: { label: 'CMOSS / JBCP', value: 'OK', formatted: 'MAPS + JBCP OK', unit: '' },
        },
      }),
    },
    {
      id: 'm113_dve', name: '360° Closed-Hatch DVE', bus: 'a818_dve', src: 'dve', dst: ['cmoss'], periodMs: 165, requiresRadar: true,
      build: () => ({
        objectId: 0x36, streamName: '360° DVE Ring', resolution: '1920×1080 @ 60Hz',
        summary: '360° Stitched Thermal/EO Driver Vision',
        signals: { flir: { label: '360° DVE FO', value: 'OK', formatted: '3.19 Gbps OK', unit: '' } },
      }),
    },
  ],
  controls: makeStandardGroundControls({ hasTurret: true }),
  faults: makeCommonFaults({ has1553: true, hasCan: true, hasGbe: true, has818: true, has1760: false }),
  scenarios: [
    {
      id: 'm113_cmoss_isolation',
      name: 'AMPV CMOSS 10GbE Isolation & Power Shedding',
      summary: 'See how CMOSS 3U OpenVPX bridges chassis CAN into GbE and sheds safely on generator loss.',
      steps: [
        { title: 'Baseline AMPV CMOSS Bridging', text: 'Notice J1939 powerpack telemetry flows into Smart PDU and gets forwarded over 10GbE to the CMOSS 3U OpenVPX chassis.', tab: 'log', action: (s) => s.repairAllFaults() },
        { title: 'Inject Main Generator Failure', text: 'On MIL-STD-1275E generator drop, non-essential CMOSS/DVE loads shed to protect the J1939 hull & 1553B turret.', tab: 'wire', action: (s) => s.toggleFault('gen_fail', true) },
        { title: 'Engage Aux Power / Restore', text: 'Enabling APU brings CMOSS and 360° DVE right back online.', tab: 'display', action: (s) => s.setControl('apuOn', true) },
        { title: 'Repair All', text: 'Full 400A AMPV bus restored.', tab: 'controls', action: (s) => { s.setControl('apuOn', false); s.repairAllFaults(); } },
      ],
    },
  ],
});

// ── 7. STRYKER 8×8 FAMILY ────────────────────────────────────────────────────
registerVehiclePack({
  id: 'stryker',
  name: 'Stryker 8×8 Family',
  shortName: 'Stryker',
  domain: 'ground',
  category: '8×8 Armored Combat Vehicle',
  modelType: 'stryker',
  maxKph: 100,
  defaultStores: 6,
  architecture: 'DVH A1 910A Power Rail + VICTORY/CMOSS 10GbE Backbone + Dual 1553B Fire Control + SAE J1939 8×8 Chassis',
  datalinks: ['JBCP / BFT', 'IBCS / FAAD C2 (M-SHORAD)', 'EPLRS / TSM Mesh', 'MUOS SATCOM'],
  power: { standard: 'MIL-STD-1275E', railLabel: '24V DC · 910A High-Output Alternator (25.5 kW)', unit: 'A', capacity: 910, baseLoad: 260, radarDraw: 195 },
  variants: [
    { id: 'm1256a1', name: 'M1256A1 ICVV-A1 (DVH)', role: 'Infantry Carrier (VICTORY/CMOSS)', deltaNote: '910A DVH A1 alternator, 10GbE VICTORY/CMOSS backbone, CROWS-J 1553B, CAT C9 + 8×8 CTIS J1939.' },
    {
      id: 'mshorad', name: 'M-SHORAD Sgt Stout', role: 'Mobile Short-Range Air Defense',
      deltaNote: 'Hot-adds 4× Leonardo RPS-42 360° AESA Radar panels (ARINC 818 fiber) + MIL-STD-1760E Hellfire/Stinger/30mm RIwP turret!',
      powerOverride: { capacity: 910, baseLoad: 360, radarDraw: 290 },
      addNodes: [
        { id: 'rps42', name: '4× RPS-42 360° AESA Radar', short: 'RPS-42 AESA', layer: 2, primaryBus: 'a818_dve', pos: [-0.2, 1.4, 0.85], powerDraw: 185, prov: 'pub', role: '4-panel S-band hemispherical AESA radar tracking UAS, helos & jets.' },
        { id: 'riwp', name: 'RIwP 1760E Hellfire/Stinger', short: 'RIwP 1760E', layer: 2, primaryBus: 'b1760_shorad', pos: [-0.35, 1.75, 0.0], rt: 16, powerDraw: 95, prov: 'pub', role: 'Reconfigurable Integrated-weapons Platform (2× Hellfire, 4× Stinger, 30mm XM914).' },
      ],
      addBuses: [{ id: 'b1760_shorad', name: 'M-SHORAD MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['fcs', 'riwp'] }],
      addMessages: [
        {
          id: 'shorad_aesa', name: 'RPS-42 360° Air Track Cue', bus: 'a818_dve', src: 'rps42', dst: ['cmoss', 'fcs'], periodMs: 110, requiresRadar: true,
          build: (pl) => ({
            objectId: 0x42, streamName: 'RPS-42 AESA S-Band', resolution: '360° 4-Panel AESA',
            summary: `AESA Active · 2 UAS Tracks · Slew Cue AZ ${pl.turretAz}°`,
            signals: { aesa: { label: 'RPS-42 AESA', value: 2, formatted: '2 UAS TRACKS LOCKED', unit: '' } },
          }),
        },
        {
          id: 'shorad_1760', name: 'RIwP Stinger/Hellfire 1760E', bus: 'b1760_shorad', src: 'fcs', dst: ['riwp'], periodMs: 190,
          build: (pl) => ({
            station: 16, sa: 10, storeType: 'AGM-114L / FIM-92',
            headerWord: pl.masterArm ? 0xE1FF : 0xE100,
            payloadWords: [pl.storesRemaining, packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20)],
            summary: `RIwP ×${pl.storesRemaining} · ${pl.masterArm ? 'ARMED / IBCS CUE' : 'SAFE'}`,
            signals: { stores: { label: 'RIwP 1760E', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× MSL (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
          }),
        },
      ],
    },
    { id: 'm1296_dragoon', name: 'M1296 Dragoon (30mm)', role: 'Unmanned 30mm Autocannon ICV', deltaNote: 'Upgrades turret 1553B to Kongsberg MCT-30 unmanned 30mm cannon + dual sights.' },
    { id: 'm1134_atgm', name: 'M1134 Anti-Tank Guided Missile', role: 'TOW-2B Tank Destroyer', deltaNote: 'Integrates dual elevated TOW-2B launcher + IBAS thermal sight on 1553B/1760.' },
  ],
  nodes: [
    { id: 'ecu', name: 'CAT C9 450hp + Allison + CTIS', short: 'CAT C9 CAN', layer: 1, isController: true, primaryBus: 'can_j1939', pos: [1.9, 0.2, 0.5], sa: 0x00, powerDraw: 55, prov: 'pub', role: '8×8 diesel engine, transmission, and 4-mode terrain CTIS on J1939 CAN.' },
    { id: 'fcs', name: 'Turret / Weapon FCS (1553B BC)', short: 'Weapon FCS', layer: 1, isController: true, primaryBus: 'b1553_wpn', pos: [0.1, 0.95, 0.0], rt: 0, powerDraw: 65, prov: 'pub', role: 'Stabilized weapon fire control & 1553B Bus Controller.' },
    { id: 'cmoss', name: 'VICTORY / CMOSS 10GbE Switch', short: 'CMOSS 10GbE', layer: 3, primaryBus: 'gbe_vdb', pos: [-0.9, 0.45, -0.5], powerDraw: 110, prov: 'pub', role: 'In-vehicle 10GbE switch + 3U OpenVPX SOSA chassis bridging all crew displays.' },
    { id: 'dve', name: '360° DVE + Thermal Sight', short: '360° DVE', layer: 2, primaryBus: 'a818_dve', pos: [2.2, 0.75, -0.35], powerDraw: 48, prov: 'pub', role: 'Optical perimeter & gunner thermal video on ARINC 818 fiber.' },
    { id: 'jbcp', name: 'Crew Displays + JBCP / IBCS', short: 'Crew MFDs', layer: 3, primaryBus: 'gbe_vdb', pos: [0.5, 0.55, -0.45], powerDraw: 60, prov: 'pub', role: 'Commander, Gunner & Squad Leader tactical battle-command screens.' },
  ],
  buses: [
    { id: 'can_j1939', name: '8×8 Chassis SAE J1939 CAN', protocol: 'J1939', layer: 1, redundant: false, nodes: ['ecu', 'fcs', 'cmoss'] },
    { id: 'b1553_wpn', name: 'Weapon FCS MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['fcs', 'cmoss'] },
    { id: 'gbe_vdb', name: 'VICTORY / CMOSS 10GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 10, nodes: ['cmoss', 'jbcp', 'fcs'] },
    { id: 'a818_dve', name: 'DVE / AESA ARINC 818 Fiber', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 6.375, nodes: ['dve', 'cmoss', 'jbcp'] },
  ],
  messages: [
    {
      id: 'st_eng', name: 'CAT C9 RPM / 8×8 CTIS', bus: 'can_j1939', src: 'ecu', dst: ['cmoss', 'fcs'], periodMs: 95,
      gatewayForward: { viaNode: 'cmoss', toBus: 'gbe_vdb', toDst: ['jbcp'] },
      build: (pl) => ({
        priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: packJ1939Rpm(pl.engineRpm, pl.torquePct),
        summary: `CAT C9 ${Math.round(pl.engineRpm)} RPM · ${Math.round(pl.speedKph)} km/h · CTIS Cross-Country`,
        signals: {
          rpm: { label: 'CAT C9 RPM', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
          speed: { label: '8×8 Speed', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
          fuel: { label: 'Fuel Level', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'st_fcs', name: 'Turret Stabilization & Fire Cmd', bus: 'b1553_wpn', src: 'fcs', dst: ['cmoss'], periodMs: 115,
      build: (pl) => ({
        rt: 2, tr: 1, sa: 3, dataWords: [packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20), pl.masterArm ? 0x0F01 : 0x0000],
        summary: `Turret AZ ${pl.turretAz}° EL ${pl.gunElev}° · 2-Axis Gyro Lock`,
        signals: { turret: { label: 'Turret 1553B', value: pl.turretAz, formatted: `AZ ${pl.turretAz}° EL ${pl.gunElev}°`, unit: '' } },
      }),
    },
    {
      id: 'st_vdb', name: 'VICTORY Shared PNT / IBCS', bus: 'gbe_vdb', src: 'cmoss', dst: ['jbcp', 'fcs'], periodMs: 170,
      build: (pl) => ({
        vlan: 20, pcp: 6, service: 'VICTORY.IBCS.Track',
        summary: `10GbE VDB · HDG ${Math.round(pl.headingDeg)}° · FAAD C2 Sync`,
        signals: {
          hdg: { label: 'VICTORY PNT', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          datalink: { label: 'VICTORY / IBCS', value: 'OK', formatted: '10GbE SYNC OK', unit: '' },
        },
      }),
    },
    {
      id: 'st_dve', name: '360° DVE Optical Video', bus: 'a818_dve', src: 'dve', dst: ['jbcp'], periodMs: 155, requiresRadar: true,
      build: () => ({
        objectId: 0x10, streamName: '360° DVE Fiber', resolution: '1920×1080 @ 60Hz',
        summary: '6.38 Gbps Perimeter Thermal/EO Ring',
        signals: { flir: { label: '360° DVE FO', value: 'OK', formatted: '6.38 Gbps OK', unit: '' } },
      }),
    },
  ],
  controls: makeStandardGroundControls({ hasTurret: true }),
  faults: makeCommonFaults({ has1553: true, hasCan: true, hasGbe: true, has818: true, has1760: true }),
  scenarios: [
    {
      id: 'stryker_mshorad_cue',
      name: 'M-SHORAD RPS-42 AESA → CMOSS → 1760E Cueing',
      summary: 'Hot-swap to M-SHORAD Sgt Stout and trace a live drone track from the 4-panel AESA radar through CMOSS 10GbE to the MIL-STD-1760E missile turret.',
      steps: [
        { title: 'Hot-Swap to M-SHORAD Variant', text: 'Watch the 4-panel RPS-42 AESA Radar (ARINC 818) and RIwP 1760E launcher dynamically appear on the 3D Stryker hull!', tab: 'controls', action: (s, app) => app.selectVariant('mshorad') },
        { title: 'Arm RIwP & Trace 1760E Interlock', text: 'Master Arm enabled — purple AESA tracks flow into CMOSS while red MIL-STD-1760E frames cue the Stinger/Hellfire pod.', tab: 'log', action: (s) => { s.setControl('masterArm', true); s.setControl('turretAz', 42); s.setControl('gunElev', 26); } },
        { title: 'Simulate 910A Alternator Failure', text: 'Look at Wire & Timing: M-SHORAD draws massive 24V amperage; losing the 910A alternator sheds Layer 2/3 radar unless aux power is switched on.', tab: 'wire', action: (s) => s.toggleFault('gen_fail', true) },
        { title: 'Recover All', text: '910A alternator restored.', tab: 'display', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});

// ── 8. M2 BRADLEY / MLRS FAMILY ──────────────────────────────────────────────
registerVehiclePack({
  id: 'bradley',
  name: 'M2 Bradley / MLRS Family',
  shortName: 'Bradley',
  domain: 'ground',
  category: 'Infantry Fighting Vehicle / MLRS',
  modelType: 'bradley',
  maxKph: 61,
  defaultStores: 2,
  architecture: 'Dual MIL-STD-1553B Digital Fire Control + IBAS/CIV FLIR Fiber + SAE J1939 VTA-903T + VICTORY GbE',
  datalinks: ['JBCP / BFT', 'AFATDS Digital Fires (M270A2)', 'SINCGARS', 'EPLRS'],
  power: { standard: 'MIL-STD-1275E', railLabel: '24V DC · 400A M2A4 High-Output Gen (11.2 kW)', unit: 'A', capacity: 400, baseLoad: 145, radarDraw: 65 },
  variants: [
    { id: 'm2a4', name: 'M2A4 Bradley IFV', role: 'Modernized IFV (675hp + Smart PDU)', deltaNote: 'Dual 1553B Fire Control, 25mm Bushmaster + TOW-2B, IBAS/CIV 2nd-gen FLIR, 400A M2A4 smart power distribution.' },
    { id: 'm2a3', name: 'M2A3 Bradley IFV', role: 'Digital Hunter-Killer IFV', deltaNote: 'Core 1553B dual-bus hunter-killer architecture (CIV hands off targets to IBAS gunner).' },
    { id: 'm3a3', name: 'M3A3 Cavalry Fighting Vehicle', role: 'Armored Recon / Scout', deltaNote: 'Expanded TOW stowage and long-range mast recon sensor telemetry.' },
    {
      id: 'm270a2', name: 'M270A2 MLRS Rocket Launcher', role: 'Deep Precision Fires (GMLRS / PrSM)',
      deltaNote: 'Replaces 25mm turret with Common Fire Control System (CFCS) + MIL-STD-1760E 12-pod GMLRS / PrSM umbilical & AFATDS link!',
      powerOverride: { capacity: 450, baseLoad: 165, radarDraw: 40 },
      addNodes: [{ id: 'mlrs', name: 'M270A2 CFCS & 1760E Pod Bus', short: 'GMLRS 1760E', layer: 2, primaryBus: 'b1760_tow', pos: [-1.1, 1.35, 0.0], rt: 15, powerDraw: 65, prov: 'pub', role: 'Programs GPS/INS target coordinates into GMLRS/PrSM missiles via MIL-STD-1760E.' }],
    },
  ],
  nodes: [
    { id: 'fcc', name: 'Bradley Fire Control Comp (BC)', short: 'FCC / BC', layer: 1, isController: true, primaryBus: 'b1553_fcs', pos: [-0.2, 0.95, 0.0], rt: 0, powerDraw: 55, prov: 'pub', role: 'Dual-redundant 1553B Bus Controller running hunter-killer ballistic equations.' },
    { id: 'ibas', name: 'IBAS Gunner + CIV Cmd Sights', short: 'IBAS / CIV', layer: 2, primaryBus: 'a818_flir', pos: [0.35, 1.45, 0.45], rt: 3, powerDraw: 58, prov: 'pub', role: 'Independent 2nd-gen FLIR + dual-target tracker over optical fiber.' },
    { id: 'tow', name: '25mm M242 & TOW-2B 1760E Pod', short: 'TOW / 25mm', layer: 2, primaryBus: 'b1760_tow', pos: [0.0, 1.25, -0.95], rt: 9, powerDraw: 45, prov: 'pub', role: 'Stabilized 25mm chain gun + MIL-STD-1760E TOW-2B launcher umbilical.' },
    { id: 'ecu', name: 'VTA-903T 675hp + HMPT-800', short: 'VTA-903T', layer: 1, primaryBus: 'can_j1939', pos: [1.8, 0.15, 0.5], sa: 0x00, powerDraw: 38, prov: 'pub', role: 'M2A4 digital engine, hydro-mechanical transmission & Smart PDU on J1939.' },
    { id: 'jbcp', name: 'VICTORY / JBCP Battle Cmd', short: 'JBCP / VDB', layer: 3, primaryBus: 'gbe_vdb', pos: [-1.1, 0.55, 0.45], powerDraw: 48, prov: 'pub', role: 'Squad & commander tactical map, target handoff, and BFT on GbE.' },
  ],
  buses: [
    { id: 'b1553_fcs', name: 'Hunter-Killer MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['fcc', 'ibas', 'tow'] },
    { id: 'b1760_tow', name: 'TOW / GMLRS MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['fcc', 'tow'] },
    { id: 'can_j1939', name: 'M2A4 Powerpack SAE J1939', protocol: 'J1939', layer: 1, redundant: false, nodes: ['ecu', 'fcc'] },
    { id: 'gbe_vdb', name: 'VICTORY / JBCP GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['fcc', 'jbcp'] },
    { id: 'a818_flir', name: 'IBAS / CIV FLIR Fiber', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['ibas', 'fcc', 'jbcp'] },
  ],
  messages: [
    {
      id: 'br_fcs', name: 'CIV→IBAS Hunter-Killer Slew', bus: 'b1553_fcs', src: 'fcc', dst: ['ibas', 'tow'], periodMs: 95,
      gatewayForward: { viaNode: 'fcc', toBus: 'gbe_vdb', toDst: ['jbcp'] },
      build: (pl) => ({
        rt: 3, tr: 0, sa: 1, dataWords: [packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20), 0x0960],
        summary: `CIV→IBAS Slew AZ ${pl.turretAz}° EL ${pl.gunElev}° · LRF 2,400m`,
        signals: { turret: { label: 'Hunter-Killer FCS', value: pl.turretAz, formatted: `AZ ${pl.turretAz}° EL ${pl.gunElev}°`, unit: '' } },
      }),
    },
    {
      id: 'br_tow', name: 'TOW-2B / GMLRS 1760E Status', bus: 'b1760_tow', src: 'fcc', dst: ['tow'], periodMs: 210,
      build: (pl) => ({
        station: 9, sa: 12, storeType: 'BGM-71F TOW-2B',
        headerWord: pl.masterArm ? 0xB2FF : 0xB200,
        payloadWords: [pl.storesRemaining, packU16(pl.turretAz, 10, 180)],
        summary: `TOW-2B ×${pl.storesRemaining} Ready · ${pl.masterArm ? 'ARMED / TOP-ATTACK' : 'SAFE'}`,
        signals: { stores: { label: '1760E Stores', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× TOW-2B (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
      }),
    },
    {
      id: 'br_eng', name: 'VTA-903T Powerpack J1939', bus: 'can_j1939', src: 'ecu', dst: ['fcc'], periodMs: 110,
      build: (pl) => ({
        priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: packJ1939Rpm(pl.engineRpm, pl.torquePct),
        summary: `VTA-903T ${Math.round(pl.engineRpm)} RPM · ${Math.round(pl.speedKph)} km/h`,
        signals: {
          rpm: { label: 'Engine RPM', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
          speed: { label: 'Track Speed', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
          fuel: { label: 'Fuel Level', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'br_flir', name: 'IBAS / CIV 2nd-Gen FLIR', bus: 'a818_flir', src: 'ibas', dst: ['jbcp', 'fcc'], periodMs: 155, requiresRadar: true,
      build: () => ({
        objectId: 0x22, streamName: 'IBAS + CIV FLIR', resolution: '1280×1024 @ 60Hz',
        summary: 'Dual-Target Autotracker Thermal Stream',
        signals: { flir: { label: 'IBAS/CIV FLIR', value: 'OK', formatted: '3.19 Gbps TRACK', unit: '' } },
      }),
    },
    {
      id: 'br_jbcp', name: 'JBCP Target Handoff', bus: 'gbe_vdb', src: 'jbcp', dst: ['fcc'], periodMs: 260,
      build: (pl) => ({
        vlan: 18, pcp: 5, service: 'JBCP.Target.Handoff',
        summary: `Squad Disembark Map · HDG ${Math.round(pl.headingDeg)}°`,
        signals: {
          hdg: { label: 'Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          datalink: { label: 'JBCP / AFATDS', value: 'OK', formatted: 'SYNC OK', unit: '' },
        },
      }),
    },
  ],
  controls: makeStandardGroundControls({ hasTurret: true }),
  faults: makeCommonFaults({ has1553: true, hasCan: true, hasGbe: true, has818: true, has1760: true }),
  scenarios: [
    {
      id: 'bradley_hunter_killer',
      name: 'Hunter-Killer 1553B Failover & TOW 1760E Checksum',
      summary: 'Trace a Commander→Gunner hunter-killer slew on dual 1553B, fail Bus A, and inspect the TOW-2B Word 31 stores checkword.',
      steps: [
        { title: 'Slew Turret & Arm TOW-2B', text: 'Commander hands off target at AZ +54°; MIL-STD-1553B commands the turret while MIL-STD-1760E verifies TOW-2B Word 31 checkword.', tab: 'log', action: (s) => { s.repairAllFaults(); s.setControl('turretAz', 54); s.setControl('masterArm', true); } },
        { title: 'Sever 1553B Bus A', text: 'Ballistic fire control immediately fails over to redundant Bus B ([B]) with zero interruption to gun stabilization.', tab: 'wire', action: (s) => s.toggleFault('cut_1553_a', true) },
        { title: 'Recover All', text: 'Dual 1553B restored.', tab: 'display', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});

// ── 9. M1 ABRAMS FAMILY ──────────────────────────────────────────────────────
registerVehiclePack({
  id: 'abrams',
  name: 'M1 Abrams Family',
  shortName: 'M1 Abrams',
  domain: 'ground',
  category: 'Main Battle Tank (66+ Ton)',
  modelType: 'abrams',
  maxKph: 67,
  defaultStores: 42,
  architecture: 'Dual MIL-STD-1553B Fire Control + 120mm Breech ADL (1760) + VICTORY GbE + Trophy APS + 1,000A Rail',
  datalinks: ['JBCP / Blue Force Tracker', 'VICTORY / IVIS-II', 'Trophy APS Threat-Cueing', 'SINCGARS / MUOS'],
  power: { standard: 'MIL-STD-1275E', railLabel: '24V DC · 1,000A Gen (28 kW) + Under-Armor Silent APU', unit: 'A', capacity: 1000, baseLoad: 340, radarDraw: 220 },
  variants: [
    {
      id: 'm1a2_sepv3_trophy', name: 'M1A2 SEPv3 + Trophy APS', role: 'Full Heavy MBT + Active Protection',
      deltaNote: '1,000A generator + Silent APU, 120mm Breech Ammunition Data Link (ADL), 3rd-Gen IFLIR fiber, and 4-panel EL/M-2133 Trophy APS radar!',
    },
    {
      id: 'm1a2_sepv3', name: 'M1A2 SEPv3 Baseline', role: 'Enhanced Power & ADL MBT',
      deltaNote: 'Removes external Trophy APS radar/launcher pods while retaining 1,000A gen, 120mm ADL, and 3rd-Gen IFLIR.',
      powerOverride: { capacity: 1000, baseLoad: 290, radarDraw: 140 },
      removeNodes: ['trophy'],
    },
    {
      id: 'm1a2_sepv2', name: 'M1A2 SEPv2', role: 'Legacy Digital MBT',
      deltaNote: 'Drops 120mm Breech ADL & Trophy APS; 650A generator rail.',
      powerOverride: { capacity: 650, baseLoad: 240, radarDraw: 110 },
      removeNodes: ['trophy', 'adl'],
    },
    {
      id: 'm1150_abv', name: 'M1150 Assault Breacher Vehicle', role: 'Mine-Clearing Breacher',
      deltaNote: 'Swaps 120mm ADL for dual M58 MICLIC linear demolition charge & plow hydraulics.',
      removeNodes: ['trophy'],
    },
  ],
  nodes: [
    { id: 'fcc', name: 'Abrams Fire Control Comp (BC)', short: 'Abrams FCC', layer: 1, isController: true, primaryBus: 'b1553_fcs', pos: [-0.2, 1.05, 0.0], rt: 0, powerDraw: 85, prov: 'pub', role: 'Dual MIL-STD-1553B Bus Controller fusing cant, wind, ammo temp, and 2-axis gun stab.' },
    { id: 'gps', name: 'GPS + CITV 3rd-Gen IFLIR', short: 'GPS / CITV', layer: 2, primaryBus: 'a818_flir', pos: [0.7, 1.45, 0.55], rt: 3, powerDraw: 95, prov: 'pub', role: 'Gunner Primary Sight & Commander Independent Thermal Viewer over ARINC 818 fiber.' },
    { id: 'adl', name: '120mm M256 Breech ADL (1760)', short: '120mm ADL', layer: 2, primaryBus: 'b1760_adl', pos: [1.35, 1.1, 0.0], rt: 8, powerDraw: 45, prov: 'pub', role: 'Ammunition Data Link programming M1147 AMP airburst/point-detonate fuzes in the breech.' },
    { id: 'trophy', name: 'Trophy APS (4× EL/M-2133 Rdr)', short: 'Trophy APS', layer: 3, primaryBus: 'gbe_vdb', pos: [-1.1, 1.35, 0.95], powerDraw: 165, prov: 'pub', role: '360° active-protection radar detecting incoming RPG/ATGMs and cueing turret slew over VICTORY GbE.' },
    { id: 'agt', name: 'AGT1500 1,500hp + X1100 + APU', short: 'AGT1500 ECU', layer: 1, primaryBus: 'can_j1939', pos: [-2.6, 0.25, 0.0], sa: 0x00, powerDraw: 65, prov: 'pub', role: 'Digital turbine ECU, X1100-3B transmission, and under-armor Silent APU on J1939.' },
    { id: 'jbcp', name: 'VICTORY / JBCP + Crew MFDs', short: 'VICTORY MFD', layer: 3, primaryBus: 'gbe_vdb', pos: [0.4, 0.65, -0.55], powerDraw: 85, prov: 'pub', role: 'Commander/Gunner/Driver multi-function displays & Blue Force Tracker on GbE.' },
  ],
  buses: [
    { id: 'b1553_fcs', name: 'Fire Control MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['fcc', 'gps', 'adl'] },
    { id: 'b1760_adl', name: '120mm Breech ADL (1760E)', protocol: '1760E', layer: 2, redundant: true, nodes: ['fcc', 'adl'] },
    { id: 'can_j1939', name: 'AGT1500 / X1100 SAE J1939', protocol: 'J1939', layer: 1, redundant: false, nodes: ['agt', 'fcc'] },
    { id: 'gbe_vdb', name: 'VICTORY / Trophy 10GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 10, nodes: ['fcc', 'jbcp', 'trophy'] },
    { id: 'a818_flir', name: '3rd-Gen IFLIR ARINC 818', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 6.375, nodes: ['gps', 'jbcp', 'fcc'] },
  ],
  messages: [
    {
      id: 'ab_fcs', name: '2-Axis Gun Stab & Ballistics', bus: 'b1553_fcs', src: 'fcc', dst: ['gps', 'adl'], periodMs: 85,
      gatewayForward: { viaNode: 'fcc', toBus: 'gbe_vdb', toDst: ['jbcp'] },
      build: (pl) => ({
        rt: 3, tr: 0, sa: 1, dataWords: [packU16(pl.turretAz, 10, 180), packU16(pl.gunElev, 10, 20), 0x0C80, pl.masterArm ? 0x01FF : 0x0000],
        summary: `M256 Stab AZ ${pl.turretAz}° EL ${pl.gunElev}° · LRF 3,200m · Lead OK`,
        signals: { turret: { label: '120mm Stab 1553B', value: pl.turretAz, formatted: `AZ ${pl.turretAz}° EL ${pl.gunElev}°`, unit: '' } },
      }),
    },
    {
      id: 'ab_adl', name: '120mm M1147 AMP Fuze Program', bus: 'b1760_adl', src: 'fcc', dst: ['adl'], periodMs: 195,
      build: (pl) => ({
        station: 8, sa: 14, storeType: 'M1147 AMP 120mm',
        headerWord: pl.masterArm ? 0x120F : 0x1200,
        payloadWords: [pl.storesRemaining, 0x0C80, 0x0002], // 3200m Airburst mode
        summary: `M1147 AMP Airburst @ 3,200m · ${pl.storesRemaining} Rds · ${pl.masterArm ? 'BREECH ARMED' : 'SAFE'}`,
        signals: { stores: { label: '120mm ADL (1760)', value: pl.storesRemaining, formatted: `${pl.storesRemaining} Rds (${pl.masterArm ? 'AIRBURST' : 'SAFE'})`, unit: '' } },
      }),
    },
    {
      id: 'ab_agt', name: 'AGT1500 Turbine / X1100 J1939', bus: 'can_j1939', src: 'agt', dst: ['fcc'], periodMs: 100,
      build: (pl) => ({
        priority: 3, pgn: 0xF004, sa: 0x00, dataBytes: packJ1939Rpm(pl.engineRpm, pl.torquePct, 110),
        summary: `AGT1500 ${Math.round(pl.engineRpm)} RPM · ${Math.round(pl.speedKph)} km/h · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          rpm: { label: 'AGT1500 Turbine', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
          speed: { label: 'Tank Speed', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
          fuel: { label: 'JP-8 Fuel', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'ab_trophy', name: 'Trophy APS 360° Threat Radar', bus: 'gbe_vdb', src: 'trophy', dst: ['jbcp', 'fcc'], periodMs: 140, requiresRadar: true,
      build: (pl) => ({
        vlan: 5, pcp: 7, service: 'Trophy.APS.Cue',
        summary: pl.apsArmed ? `Trophy ARMED · 4× Radar Active · Slew-to-Cue Ready` : 'Trophy APS STANDBY',
        signals: {
          datalink: { label: 'Trophy APS / VDB', value: pl.apsArmed ? 'ARMED' : 'STBY', formatted: pl.apsArmed ? '360° APS ARMED' : 'STANDBY', unit: '' },
          hdg: { label: 'Hull Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'ab_flir', name: '3rd-Gen IFLIR Dual-Band Optical', bus: 'a818_flir', src: 'gps', dst: ['jbcp', 'fcc'], periodMs: 145, requiresRadar: true,
      build: () => ({
        objectId: 0x33, streamName: '3rd-Gen IFLIR (MWIR+LWIR)', resolution: '1920×1080 @ 60Hz',
        summary: '6.38 Gbps Dual-Band IFLIR to Gunner & Commander',
        signals: { flir: { label: '3rd-Gen IFLIR FO', value: 'OK', formatted: '6.38 Gbps DUAL-BAND', unit: '' } },
      }),
    },
  ],
  controls: makeStandardGroundControls({ hasTurret: true, hasAps: true }),
  faults: makeCommonFaults({ has1553: true, hasCan: true, hasGbe: true, has818: true, has1760: true }),
  scenarios: [
    {
      id: 'abrams_full_killchain',
      name: 'SEPv3 Kill-Chain: IFLIR → 1553B → 120mm ADL + Silent APU',
      summary: 'Trace all 5 buses running concurrently on an M1A2 SEPv3: 3rd-Gen IFLIR fiber, dual 1553B stabilization, 120mm Breech ADL fuze programming, Trophy APS, and 1,000A Silent APU backup.',
      steps: [
        { title: 'Program 120mm M1147 AMP Fuze via ADL', text: 'Master Arm enabled — inspect the red 1760E Breech ADL packets programming the airburst distance with a verified Word 31 checkword.', tab: 'log', action: (s) => { s.repairAllFaults(); s.setControl('masterArm', true); s.setControl('turretAz', -28); } },
        { title: 'Cut 1553B Bus A During Stabilization', text: 'Abrams Fire Control immediately flips to Bus B ([B]) — 2-axis 120mm gun stabilization never drops a single cycle.', tab: 'wire', action: (s) => s.toggleFault('cut_1553_a', true) },
        { title: 'Lose 1,000A Main Gen → Silent APU Rescue', text: 'Main generator fails, shedding Trophy APS & IFLIR until we kick on the under-armor Silent APU.', tab: 'wire', action: (s) => s.toggleFault('gen_fail', true) },
        { title: 'Engage Under-Armor Silent APU', text: 'Silent APU restores power margin so Trophy APS, 3rd-Gen IFLIR, and VICTORY come straight back online — even in silent watch!', tab: 'display', action: (s) => s.setControl('apuOn', true) },
        { title: 'Restore Full Combat Bus', text: 'All systems nominal.', tab: 'controls', action: (s) => { s.setControl('apuOn', false); s.repairAllFaults(); } },
      ],
    },
  ],
});
