// Air Platform Vehicle Packs: UH-60 Black Hawk, C-17 Globemaster III, C-130J Super Hercules, CH-47 Chinook
// Coordinates are in vehicle-local meters: +X = Nose/Forward, +Y = Up, +Z = Starboard/Right.

import { registerVehiclePack } from '../core/pack_registry.js';
import { computeWarnings } from '../core/warnings.js';
import { packU16, makeStandardAirControls, makeCommonFaults, markDump, dumpDrained, dumpPeakRose, showSilentFrame, silentFrameShown } from './shared.js';

// ── 1. UH-60 BLACK HAWK ──────────────────────────────────────────────────────
registerVehiclePack({
  id: 'uh60',
  name: 'UH-60 Black Hawk',
  shortName: 'UH-60',
  domain: 'air',
  category: 'Rotary-Wing Utility / SOF',
  modelType: 'uh60',
  cruiseKt: 150,
  defaultStores: 8,
  criticalSignals: ['attitude', 'rpm', 'torque'],
  architecture: 'Rockwell Collins CAAS / FACE & MOSA Open Flight Deck + Dual-Redundant MIL-STD-1553B',
  datalinks: ['Link 16 (MIDS-JTRS)', 'JBCP / Blue Force Tracker', 'SADL / EPLRS', 'MUOS UHF SATCOM', 'Ku-CDL HAWKLINK (MH-60R)'],
  power: { standard: 'MIL-STD-704F', railLabel: '115V 400Hz 3Φ + 28V DC', unit: 'kVA', capacity: 90, baseLoad: 24, radarDraw: 9 },
  variants: [
    {
      id: 'uh60m', name: 'UH-60M Baseline', role: 'Tactical Utility Assault',
      deltaNote: 'Dual-redundant 1553B AFCS/FADEC, ARINC 429 EGI/CNS, CAAS GbE glass cockpit, nose EO/IR FLIR.',
    },
    {
      id: 'mh60m_dap', name: 'MH-60M DAP (160th SOAR)', role: 'Direct Action Penetrator',
      deltaNote: 'Hot-adds AN/APQ-187 Silent Knight TF/TA radar fiber node + full 4-station MIL-STD-1760E Hellfire/JAGM weapons bus.',
      powerOverride: { capacity: 110, baseLoad: 32, radarDraw: 14 },
      addNodes: [
        { id: 'tfradar', name: 'AN/APQ-187 Silent Knight Radar', short: 'APQ-187', layer: 2, primaryBus: 'a818_eoir', pos: [4.2, -0.15, 0.45], powerDraw: 8, prov: 'pub', role: 'Terrain-Following / Terrain-Avoidance Ku-band radar feeding ARINC 818 fiber.' },
        { id: 'esss', name: 'ESSS 4-Station Smart Pylons', short: '1760 ESSS', layer: 2, primaryBus: 'b1760_sms', pos: [0.4, 0.1, 2.1], rt: 14, powerDraw: 6, prov: 'pub', role: 'MIL-STD-1760E stores umbilical for AGM-114 Hellfire, JAGM, M134, and M230.' },
      ],
      addBuses: [
        { id: 'b1760_sms', name: 'Stores MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['mc', 'esss'] },
      ],
      addMessages: [
        {
          id: 'dap_tf_radar', name: 'TF/TA Terrain Sweep', bus: 'a818_eoir', src: 'tfradar', dst: ['caas', 'mc'], periodMs: 140, requiresRadar: true,
          build: (pl) => ({
            objectId: 0x18, streamName: 'APQ-187 TF/TA', resolution: '1024×1024 Ku-Band',
            summary: `TF Clearance ${Math.round(pl.altitudeFt)}ft · Terrain Lock OK`,
            signals: { tfClear: { label: 'TF Radar Clr', value: Math.round(pl.altitudeFt), formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' } },
          }),
        },
        {
          id: 'dap_1760_sms', name: 'ESSS Stores Poll / Arm', bus: 'b1760_sms', src: 'mc', dst: ['esss'], periodMs: 260,
          build: (pl) => ({
            xfer: 'BC_RT', station: 14, sa: 12, storeType: 'AGM-114R',
            headerWord: pl.masterArm ? 0xA1FF : 0xA100,
            payloadWords: [pl.storesRemaining, packU16(pl.headingDeg, 10), pl.masterArm ? 0x0001 : 0x0000],
            summary: `AGM-114R ×${pl.storesRemaining} · ${pl.masterArm ? 'ARMED / CONSENT' : 'SAFE'}`,
            signals: { stores: { label: '1760 Stores', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× AGM-114R (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
          }),
        },
      ],
    },
    {
      id: 'hh60w', name: 'HH-60W Jolly Green II', role: 'Combat Search & Rescue (CSAR)',
      deltaNote: 'Adds Tactical Mission System (TMS) GbE node, MAWS/DIRCM countermeasures bus, and Personnel Locator System.',
      powerOverride: { capacity: 110, baseLoad: 30, radarDraw: 12 },
      addNodes: [
        { id: 'tms', name: 'Tactical Mission System (TMS)', short: 'TMS Rack', layer: 3, primaryBus: 'gbe_caas', pos: [-0.9, 0.25, -0.55], powerDraw: 7, prov: 'pub', role: 'CSAR sensor fusion, PLS encrypted survivor beacon, and SATCOM gateway.' },
      ],
      addMessages: [
        {
          id: 'csar_pls', name: 'TMS / PLS Survivor Track', bus: 'gbe_caas', src: 'tms', dst: ['caas', 'link16'], periodMs: 220,
          build: (pl) => ({
            vlan: 40, pcp: 6, service: 'TMS.CSAR.Beacon',
            summary: `PLS Beacon Brg ${Math.round((pl.headingDeg + 18) % 360)}° · Encrypted LPI`,
            signals: { csar: { label: 'PLS Track', value: 1, formatted: `BRG ${Math.round((pl.headingDeg + 18) % 360)}° LOCK`, unit: '' } },
          }),
        },
      ],
    },
    {
      id: 'mh60r', name: 'MH-60R Seahawk', role: 'Maritime ASW / ASuW',
      deltaNote: 'Adds AN/APS-153(V) Multi-Mode Radar fiber link, ALFS dipping sonar processor, and Ku-band HAWKLINK.',
      powerOverride: { capacity: 105, baseLoad: 31, radarDraw: 13 },
      addNodes: [
        { id: 'aps153', name: 'AN/APS-153(V) Maritime Radar', short: 'APS-153', layer: 2, primaryBus: 'a818_eoir', pos: [2.2, -0.75, 0], powerDraw: 9, prov: 'pub', role: 'ISAR periscope-detection radar over ARINC 818 optical fiber.' },
        { id: 'alfs', name: 'AN/AQS-22 ALFS Sonar Proc', short: 'ALFS Sonar', layer: 3, primaryBus: 'gbe_caas', pos: [-0.6, -0.45, 0.2], powerDraw: 6, prov: 'pub', role: 'Airborne Low-Frequency Dipping Sonar & acoustic processor.' },
      ],
      addMessages: [
        {
          id: 'asw_sonar', name: 'ALFS Acoustic Track', bus: 'gbe_caas', src: 'alfs', dst: ['caas', 'link16'], periodMs: 240,
          build: () => ({
            vlan: 55, pcp: 5, service: 'ASW.ALFS.Contact',
            summary: 'Dipping Sonar Active · 2 Surface / 1 Subsurface Track',
            signals: { asw: { label: 'ALFS Sonar', value: 3, formatted: '3 TRACKS (HAWKLINK)', unit: '' } },
          }),
        },
      ],
    },
    {
      id: 'vh60n', name: 'VH-60N White Hawk', role: 'Executive Presidential Transport',
      deltaNote: 'Adds TEMPEST-isolated encrypted executive SATCOM/voice rack strictly air-gapped from flight-critical 1553B buses.',
      addNodes: [
        { id: 'tempest', name: 'TEMPEST Exec SATCOM Rack', short: 'TEMPEST', layer: 3, primaryBus: 'gbe_caas', pos: [-1.1, 0.25, 0.45], powerDraw: 6, prov: 'pub', role: 'RED/BLACK isolated Ka/UHF secure voice & comms suite.' },
      ],
    },
  ],
  nodes: [
    { id: 'mc', name: 'Dual Mission Computer / BC', short: 'MC / BC', layer: 1, isController: true, primaryBus: 'b1553_flt', pos: [2.4, 0.1, 0.0], rt: 0, powerDraw: 6, prov: 'pub', role: 'Dual-redundant MIL-STD-1553B Bus Controller & Layer 1↔3 gateway.' },
    { id: 'afcs', name: 'Digital AFCS / Flight Control', short: 'AFCS', layer: 1, primaryBus: 'b1553_flt', pos: [1.5, 0.55, 0.0], rt: 2, powerDraw: 5, prov: 'pub', role: '4-axis stability augmentation, collective/cyclic actuator control.' },
    { id: 'fadec', name: '2× T700-GE-701D FADEC', short: 'T700 FADEC', layer: 1, primaryBus: 'b1553_flt', pos: [-0.2, 0.85, 0.0], rt: 4, powerDraw: 4, prov: 'pub', role: 'Dual turboshaft digital engine control, torque matching, Np/Ng governance.' },
    { id: 'egi', name: 'Dual EGI (Embedded GPS/INS)', short: 'EGI PNT', layer: 1, primaryBus: 'a429_nav', pos: [2.8, -0.25, -0.45], rt: 6, powerDraw: 3, prov: 'pub', role: 'SAASM/M-Code GPS + Ring-Laser Gyro INS transmitting ARINC 429 & 1553B.' },
    { id: 'caas', name: 'CAAS 4× MFD Glass Cockpit', short: 'CAAS MFDs', layer: 3, primaryBus: 'gbe_caas', pos: [3.2, 0.35, 0.0], powerDraw: 8, prov: 'pub', role: '4× 6×8" sunlight-readable multifunction displays on switched GbE.' },
    { id: 'eoir', name: 'Nose EO/IR FLIR Turret', short: 'EO/IR FLIR', layer: 2, primaryBus: 'a818_eoir', pos: [4.35, -0.35, 0.0], powerDraw: 7, prov: 'pub', role: 'Stabilized MWIR/HD camera streaming uncompressed video over ARINC 818 fiber.' },
    { id: 'ase', name: 'ASE / AN/ALQ-144 & CMWS', short: 'ASE / DIRCM', layer: 1, primaryBus: 'b1553_flt', pos: [-3.8, 0.45, 0.0], rt: 9, powerDraw: 5, prov: 'pub', role: 'Missile warning, radar warning receiver, and flare/IR countermeasures.' },
    { id: 'link16', name: 'Link 16 / JBCP / SATCOM', short: 'Link 16', layer: 3, primaryBus: 'gbe_caas', pos: [-1.4, 0.72, 0.0], powerDraw: 6, prov: 'pub', role: 'Off-board tactical datalink & Blue Force Tracker gateway.' },
  ],
  buses: [
    { id: 'b1553_flt', name: 'Flight/Engine MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, backupBc: 'afcs', nodes: ['mc', 'afcs', 'fadec', 'ase'] },
    { id: 'a429_nav', name: 'EGI / CNS ARINC 429', protocol: 'ARINC429', layer: 1, redundant: false, nodes: ['egi', 'mc', 'caas'] },
    { id: 'gbe_caas', name: 'CAAS Mission GbE Backbone', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['mc', 'caas', 'link16'] },
    { id: 'a818_eoir', name: 'EO/IR ARINC 818 Optical', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['eoir', 'caas', 'mc'] },
  ],
  messages: [
    {
      id: 'uh60_sync_flt', name: 'Flight 10 Hz BCAST Sync (MC17)', bus: 'b1553_flt', src: 'mc', dst: ['fadec', 'afcs', 'ase'], periodMs: 100, isBroadcast: true,
      build: () => ({ xfer: 'BCAST', mc: 17, dataWords: [0], summary: 'Major-frame synchronise (mode code 17)' }),
    },
    {
      id: 'uh60_sync_1760', name: 'Stores 10 Hz BCAST Sync (MC17)', bus: 'b1760_sms', src: 'mc', dst: ['esss'], periodMs: 100, isBroadcast: true,
      build: () => ({ xfer: 'BCAST', mc: 17, dataWords: [0], summary: 'Major-frame synchronise (mode code 17)' }),
    },
    {
      id: 'uh60_fadec', name: 'T700 Torque / Np Status', bus: 'b1553_flt', src: 'fadec', dst: ['mc', 'afcs'], periodMs: 120,
      gatewayForward: { viaNode: 'mc', toBus: 'gbe_caas', toDst: ['caas'] },
      build: (pl) => ({
        rt: 4, tr: 1, sa: 2, xfer: 'RT_BC',
        dataWords: [packU16(pl.torquePct, 10), packU16(pl.engineRpm, 10), packU16(pl.fuelPct, 10), 0x0A12],
        summary: `TRQ ${pl.torquePct.toFixed(0)}% · Nr ${pl.engineRpm.toFixed(0)}% · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          torque: { label: 'Engine Torque', value: pl.torquePct, formatted: `${pl.torquePct.toFixed(0)}%`, unit: '%' },
          rpm: { label: 'Main Rotor Nr', value: pl.engineRpm, formatted: `${pl.engineRpm.toFixed(0)}%`, unit: '%' },
          fuel: { label: 'Fuel Quantity', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'uh60_afcs', name: 'AFCS Cyclic / Collective Cmd', bus: 'b1553_flt', src: 'mc', dst: ['afcs'], periodMs: 100,
      build: (pl) => ({
        rt: 2, tr: 0, sa: 1, xfer: 'BC_RT',
        dataWords: [packU16(pl.collective, 10), packU16(pl.pitch, 10, 90), packU16(pl.roll, 10, 90)],
        summary: `Coll ${pl.collective}% · Pitch ${pl.pitch}° · Roll ${pl.roll}°`,
        signals: {
          attitude: { label: 'AFCS Pitch/Roll', value: pl.pitch, formatted: `P ${pl.pitch >= 0 ? '+' : ''}${pl.pitch}° / R ${pl.roll >= 0 ? '+' : ''}${pl.roll}°`, unit: '' },
        },
      }),
    },
    {
      id: 'uh60_afcs_fadec', name: 'AFCS → FADEC Control Demand (RT-to-RT)', bus: 'b1553_flt', src: 'afcs', dst: ['fadec'], periodMs: 100,
      build: (pl) => ({
        rt: 4, rt2: 2, sa: 3, sa2: 2, xfer: 'RT_RT',
        dataWords: [packU16(pl.collective, 10), packU16(pl.throttle, 10)],
        summary: `AFCS → FADEC control demand · collective ${pl.collective}%`,
      }),
    },
    {
      id: 'uh60_maint_dump', name: 'Flight Maintenance Dump (32 words)', bus: 'b1553_flt', src: 'mc', dst: ['fadec'], isEvent: true,
      build: () => ({
        rt: 4, tr: 0, sa: 30, xfer: 'BC_RT',
        dataWords: Array.from({ length: 32 }, (_, i) => (0x2000 + i) & 0xFFFF),
        summary: 'Aperiodic maintenance dump · 32 data words',
      }),
    },
    {
      id: 'uh60_egi_alt', name: 'EGI Baro-Inertial Alt / IAS', bus: 'a429_nav', src: 'egi', dst: ['mc', 'caas'], periodMs: 140,
      build: (pl) => ({
        labelOctal: 0o203, sdi: 1, bnrValue: Math.round(pl.altitudeFt), ssm: 3,
        summary: `ALT ${Math.round(pl.altitudeFt)} ft · IAS ${Math.round(pl.airspeedKt)} kt · HDG ${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`,
        signals: {
          alt: { label: 'Altitude (A429 L203)', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
          speed: { label: 'Airspeed (IAS)', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
          hdg: { label: 'Heading (True)', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'uh60_ase', name: 'CMWS / ASE Threat Heartbeat', bus: 'b1553_flt', src: 'ase', dst: ['mc'], periodMs: 280,
      build: () => ({
        rt: 9, tr: 1, sa: 8, xfer: 'RT_BC', dataWords: [0x001E, 0x001E, 0x0001],
        summary: 'CMWS Nominal · 30 Chaff / 30 Flare · 0 Threats',
        signals: { ase: { label: 'ASE / CMWS', value: 'ARMED', formatted: 'NOMINAL (30F/30C)', unit: '' } },
      }),
    },
    {
      id: 'uh60_eoir', name: 'FLIR MWIR Video Container', bus: 'a818_eoir', src: 'eoir', dst: ['caas'], periodMs: 160, requiresRadar: true,
      build: () => ({
        objectId: 0x04, streamName: 'Nose EO/IR FLIR', resolution: '1280×1024 @ 60Hz',
        summary: 'ADVP 3.19 Gbps Uncompressed FLIR Frame',
        signals: { flir: { label: 'EO/IR Fiber', value: 'LOCK', formatted: '3.19 Gbps 60Hz OK', unit: '' } },
      }),
    },
    {
      id: 'uh60_link16', name: 'Link 16 PPLI / BFT Track', bus: 'gbe_caas', src: 'link16', dst: ['caas', 'mc'], periodMs: 320,
      build: (pl) => ({
        vlan: 20, pcp: 5, service: 'Link16.J2.2.PPLI',
        summary: `PPLI Broadcast · HDG ${Math.round(pl.headingDeg)}° · 4 Friendly Air Tracks`,
        signals: { datalink: { label: 'Link 16 / BFT', value: 4, formatted: '4 FRIENDLY · SYNC OK', unit: '' } },
      }),
    },
  ],
  controls: makeStandardAirControls(),
  faults: makeCommonFaults({ has1553: true, hasCan: false, hasGbe: true, has818: true, has1760: true }),
  scenarios: [
    {
      id: 'uh60_1553_failover',
      name: '1553B Bus A Cut → Automatic Bus B Failover',
      summary: 'Sever flight-critical MIL-STD-1553B Bus A and watch the BC fail over seamlessly to Bus B, then cut Bus B to watch MFD torque/rotor gauges turn STALE.',
      steps: [
        { title: 'Baseline Dual-Bus Operation', text: 'Watch amber MIL-STD-1553B packets polling the T700 FADEC and AFCS on Bus A, while the Mission Computer bridges torque/fuel onto the cyan CAAS GbE glass cockpit.', tab: 'display', action: (s) => s.repairAllFaults() },
        { title: 'Sever MIL-STD-1553B Bus A', text: 'Bus A is now open. Notice every 1553B frame immediately fails over to Bus B ([B] tag in the Bus Log & amber-gold packets in 3D) with zero loss of torque or AFCS telemetry!', tab: 'log', action: (s) => s.toggleFault('cut_1553_a', true) },
        { title: 'Sever Redundant Bus B (Dual Loss)', text: 'With both Bus A and Bus B cut, T700 FADEC & AFCS frames stop arriving. Switch to Crew Display — Torque, Nr, and Fuel immediately flip to STALE while ARINC 429 Altitude & EO/IR Fiber stay alive!', tab: 'display', action: (s) => s.toggleFault('cut_1553_b', true) },
        { title: 'Restore Redundant Buses', text: 'All faults cleared — Bus A recovers and fresh 1553B data immediately clears every STALE flag.', tab: 'wire', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'uh60_layer_isolation',
      name: '4-Layer Isolation: GbE Switch Failure vs Flight Control',
      summary: 'Prove why Layer 3 C4ISR Ethernet is physically isolated from Layer 1 safety-critical flight buses.',
      steps: [
        { title: 'Drop the CAAS GbE Switch', text: 'The Layer 3 Gigabit Ethernet switch has failed — Link 16 and gateway-bridged CAAS feeds go dark. Yet look at 3D and Wire & Timing: Layer 1 MIL-STD-1553B and ARINC 429 keep flying uninterrupted!', tab: 'wire', action: (s) => { s.repairAllFaults(); s.toggleFault('gbe_switch', true); } },
        { title: 'Also Cut ARINC 818 EO/IR Fiber', text: 'Now even the 3.19 Gbps FLIR fiber is severed — still zero impact on AFCS or FADEC control loops.', tab: 'log', action: (s) => s.toggleFault('fiber_cut', true) },
        { title: 'Recover Mission Systems', text: 'Mission GbE and EO/IR fiber restored.', tab: 'display', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'uh60_babbler',
      name: 'Babbling RT Isolation on 1553B',
      summary: 'Inject a rogue unscheduled transmitter on 1553B and watch the Bus Controller isolate it after 5 parity/slot violations.',
      steps: [
        { title: 'Inject Babbling LRU', text: 'Watch red parity-error frames erupt in 3D and the Bus Log. After 5 illegal transmissions, the Bus Controller commands RT isolation so nominal flight traffic continues safely.', tab: 'log', action: (s) => { s.repairAllFaults(); s.toggleFault('babbler', true); } },
        { title: 'Inspect the Corrupted 1553B Word', text: 'Click any red BABBLE row in the Bus Log (or open Decoder) to see the failed odd-parity check and ME (Message Error) status bit.', tab: 'decoder', action: () => {} },
        { title: 'Clear Fault', text: 'Node reset and returned to service.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'uh60_bus_tour',
      name: 'UH-60 Bus Architecture Tour',
      summary: 'Trace the Black Hawk flight-control, navigation, mission-computer and EO/IR paths; inspect AFCS-to-FADEC RT-to-RT traffic.',
      steps: [
        { title: 'Flight / Engine 1553B', text: 'Addresses, rates and message names are illustrative, built from public sources. The mission computer schedules flight commands while FADEC returns torque and rotor-state telemetry. Inspect the separate AFCS-to-FADEC RT-to-RT transaction.', evidence: 'The selected scope frame shows RT-to-RT command words, both terminal responses and the data transfer.', tab: 'wire', focus: { buses: ['b1553_flt'], nodes: ['mc', 'afcs', 'fadec', 'ase'] }, camera: 'top', waitFor: (s) => s.log.some(f => f.msgId === 'uh60_afcs_fadec'), waitText: 'Waiting for the next AFCS → FADEC RT-to-RT transfer…', select: { msgId: 'uh60_afcs_fadec' }, scope: true, expect: (s) => s.selectedFrame?.decoded?.xfer === 'RT_RT' },
        { title: 'EGI / CNS ARINC 429', text: 'The EGI sends navigation words to mission and cockpit systems over its separate one-way ARINC 429 link.', evidence: 'Follow the EGI connection; it is separate from the redundant flight-control bus.', tab: 'wire', focus: { buses: ['a429_nav'], nodes: ['egi', 'mc', 'caas'] }, camera: 'iso' },
        { title: 'CAAS Mission Ethernet', text: 'The CAAS displays and tactical datalink attach to the mission Ethernet backbone, which receives selected data through the mission computer gateway.', evidence: 'The cyan GbE backbone is a mission-system path, not the safety-critical 1553B control bus.', tab: 'wire', focus: { buses: ['gbe_caas'], nodes: ['mc', 'caas', 'link16'] }, camera: 'side' },
        { title: 'EO/IR ARINC 818', text: 'The nose FLIR video stream uses a dedicated high-rate optical link into the cockpit and mission computer.', evidence: 'The fiber path carries video independently of the 1553B control transactions.', tab: 'wire', focus: { buses: ['a818_eoir'], nodes: ['eoir', 'caas', 'mc'] }, camera: 'iso' },
      ],
    },
    {
      id: 'uh60_bus_load',
      name: 'UH-60 Bus Load & Frame Overrun',
      summary: 'Compare spare-time maintenance transfers with an immediate burst that exceeds a 12.5 ms minor frame.',
      steps: [
        { title: 'Maintenance Dump in Spare Time', text: 'Queue eight aperiodic 32-word transfers with the spare-time policy. The BC schedule inserts them only into unused minor-frame capacity.', evidence: 'The load meter peaks while the batch drains, with no frame overrun.', tab: 'wire', focus: { buses: ['b1553_flt'], nodes: ['mc', 'fadec'] }, camera: 'top', action: (s) => { markDump(s, 'b1553_flt'); s.queueAperiodic('b1553_flt', 'uh60_maint_dump', { policy: 'spare', count: 8 }); }, waitFor: (s) => dumpDrained(s, 'b1553_flt', 'uh60_maint_dump'), waitText: 'Waiting for the spare-time dump to drain…', select: { busId: 'b1553_flt', msgId: 'uh60_maint_dump' }, scope: true, expect: (s) => s.getBusTiming('b1553_flt').overruns === 0 && dumpPeakRose(s, 'b1553_flt') },
        { title: 'Immediate Burst Overruns the Frame', text: 'The same payload is sent immediately. The simulator carries the late start into the following minor frame and marks the overrun rather than dropping the burst.', evidence: 'Inspect the selected bus timeline after the overrun condition is reached.', tab: 'wire', action: (s) => s.queueAperiodic('b1553_flt', 'uh60_maint_dump', { policy: 'immediate', count: 24 }), waitFor: (s) => s.getBusTiming('b1553_flt').overruns > 0, waitText: 'Waiting for the immediate burst to exceed the minor-frame budget…', select: { busId: 'b1553_flt', msgId: 'uh60_maint_dump' }, scope: true, expect: (s) => s.getBusTiming('b1553_flt').overruns > 0 && s.selectedFrame?.msgId === 'uh60_maint_dump' },
      ],
    },
    {
      id: 'uh60_bc_takeover',
      name: 'UH-60 Bus Controller Takeover',
      summary: 'Follow primary-BC loss, the silent interval, and the backup AFCS resuming the flight schedule.',
      steps: [
        { title: 'Mission Computer BC Fails', text: 'The primary mission-computer BC stops issuing commands. The simulation pauses during the silent interval so the WARNING can be inspected before takeover.', evidence: 'The caution/warning panel marks the silent BC condition as a WARNING.', tab: 'display', focus: { buses: ['b1553_flt'], nodes: ['mc', 'afcs', 'fadec'] }, action: (s, app) => { s.toggleFault('bc_fail:b1553_flt', true); app.setPaused(true); }, expect: (s) => computeWarnings(s).some(w => w.level === 'WARNING' && w.text === `${s.busState.get('b1553_flt').name} BC SILENT`) },
        { title: 'Silent Minor Frames on the Timeline', text: 'Still paused, the simulation steps one 12.5 ms minor frame at a time. With no BC issuing commands, no RT may talk, so the flight/engine bus carries nothing at all.', evidence: 'On the Wire tab, the flight bus frame timeline reads "frame #N idle": the minor frame since BC FAILED carried no transactions, and the newest frame on this bus (selected in the scope) predates the failure.', tab: 'wire', action: (s, app) => { app.setPaused(true); showSilentFrame(s, 'b1553_flt'); }, waitFor: (s) => silentFrameShown(s, 'b1553_flt') || !s.busState.get('b1553_flt').bcFail || s.busState.get('b1553_flt').bcFail.tookOver, waitText: 'Waiting for a missed minor frame to close…', select: { busId: 'b1553_flt' }, scope: true, expect: (s) => silentFrameShown(s, 'b1553_flt') && s.selectedFrame?.busId === 'b1553_flt' && s.selectedFrame.ts <= s.busState.get('b1553_flt').bcFail.atSec },
        { title: 'AFCS Backup BC Takes Control', text: 'Resume the simulation. After three missed 12.5 ms minor frames, the AFCS takes control and the flight/engine schedule resumes.', evidence: 'The BC SILENT warning clears and the caution/warning panel now shows BACKUP BC.', tab: 'display', action: (s, app) => app.setPaused(false), waitFor: (s) => s.busState.get('b1553_flt').bcFail?.tookOver === true, waitText: 'Waiting for the backup BC to take control…', expect: (s) => s.busState.get('b1553_flt').activeBc === 'afcs' && computeWarnings(s).some(w => w.level === 'CAUTION' && w.text === `${s.busState.get('b1553_flt').name} BACKUP BC`) },
        { title: 'Inspect the Takeover Log', text: 'The controller handoff is also recorded as a system event in the Bus Log.', evidence: 'Find the BACKUP BC line showing the AFCS took control.', tab: 'log', expect: (s) => s.log.some(f => f.tag === 'BACKUP BC' && /AFCS/.test(f.summary)) },
        { title: 'Restore Primary Control', text: 'Clear the injected BC failure and return the bus to its baseline controller.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'uh60_no_response',
      name: 'UH-60 Unresponsive FADEC Terminal',
      summary: 'Follow a no-response timeout, redundant-channel retry, and stale engine telemetry.',
      steps: [
        { title: 'FADEC Stops Answering', text: 'Inject a no-response condition on the FADEC RT. The scope shows the 14 µs timeout, followed by a retry on redundant Bus B.', evidence: 'Select the retry frame and verify its timeout gap and Bus B channel.', tab: 'wire', focus: { buses: ['b1553_flt'], nodes: ['fadec', 'mc', 'afcs'] }, action: (s) => s.toggleFault('no_resp:fadec', true), waitFor: (s) => s.log.some(f => f.msgId === 'uh60_fadec' && f.isRetry && f.busChannel === 'B'), waitText: 'Waiting for the RT timeout and Bus B retry…', select: { msgId: 'uh60_fadec' }, scope: true, expect: (s) => s.selectedFrame?.isRetry && s.selectedFrame.busChannel === 'B' && s.selectedFrame.decoded.gaps.some(g => g.us === 14) },
        { title: 'Torque Data Ages to STALE', text: 'Repeated polls still receive no FADEC response. The last valid torque value remains visible with an increasing age until it crosses the freshness threshold.', evidence: 'The torque value is marked STALE and its age exceeds 600 ms.', tab: 'display', waitFor: (s) => s.getSignal('torque').status === 'STALE', waitText: 'Waiting for the last valid torque value to age…', expect: (s) => s.getSignal('torque').status === 'STALE' && s.getSignal('torque').ageMs >= 600 },
        { title: 'Restore FADEC Telemetry', text: 'Clear the RT fault and wait for a fresh torque poll to replace the stale value.', tab: 'controls', action: (s) => s.repairAllFaults(), waitFor: (s) => s.getSignal('torque').status === 'OK', waitText: 'Waiting for a fresh RT response…', expect: (s) => s.getSignal('torque').status === 'OK' },
      ],
    },
  ],
});

// ── 2. C-17 GLOBEMASTER III ──────────────────────────────────────────────────
registerVehiclePack({
  id: 'c17',
  name: 'C-17 Globemaster III',
  shortName: 'C-17A',
  domain: 'air',
  category: 'Strategic Airlifter',
  modelType: 'c17',
  cruiseKt: 450,
  defaultStores: 0,
  architecture: 'Quad-Redundant Digital Fly-by-Wire (EFCS) on 4× MIL-STD-1553B + ARINC 429 PW2040 FADECs + 360 kVA Power',
  datalinks: ['Link 16 (MIDS)', 'Ka/Ku SATCOM (BFT / Beyond-LOS)', 'ACARS / FANS 1/A Civil CNS/ATM', 'HF/UHF HaveQuick'],
  power: { standard: 'MIL-STD-704E', railLabel: '4× 90 kVA IDGs (115V 400Hz) + Cabin 60Hz', unit: 'kVA', capacity: 360, baseLoad: 118, radarDraw: 22 },
  variants: [
    { id: 'c17_b18', name: 'C-17A Block 18 Standard', role: 'Strategic & Tactical Airlift', deltaNote: '4× quad-redundant EFCS 1553B channels, 4× PW2040 ARINC 429 FADECs, dual HUD, LAIRCM.' },
    { id: 'c17_medevac', name: 'C-17A Aeromedical (AE)', role: 'Flying ICU / Medevac', deltaNote: 'Activates cabin 60Hz medical power bus & patient telemetry node on Layer 3 GbE.' , powerOverride: { capacity: 360, baseLoad: 162, radarDraw: 22 },
      addNodes: [{ id: 'medbus', name: 'AE Medical Telemetry & 60Hz Bus', short: 'Medevac Bus', layer: 3, primaryBus: 'gbe_mis', pos: [-1.2, 0.0, 0.6], powerDraw: 28, prov: 'pub', role: 'Patient ICU monitors and cabin environmental bus isolated from EFCS.' }],
    },
    { id: 'c17_airdrop', name: 'C-17A Precision Airdrop (JPADS)', role: 'Heavy Airdrop / Cargo Ramp', deltaNote: 'Adds Loadmaster JPADS wireless/GbE mission computer & cargo ramp ADS release interlocks.',
      addNodes: [{ id: 'jpads', name: 'JPADS Loadmaster Computer', short: 'JPADS LM', layer: 3, primaryBus: 'gbe_mis', pos: [-4.2, -0.1, 0.0], powerDraw: 6, prov: 'pub', role: 'Computes wind-corrected airdrop release points & feeds HUD cueing.' }],
    },
  ],
  nodes: [
    { id: 'mc', name: 'Quad Mission Computer (MC)', short: 'Mission Comp', layer: 1, isController: true, primaryBus: 'b1553_efcs', pos: [4.2, 0.2, 0.0], rt: 0, powerDraw: 14, prov: 'pub', role: 'Central 1553B Bus Controller bridging EFCS, navigation, and cockpit displays.' },
    { id: 'efcs', name: 'Quad-Redundant EFCS (4× FCC)', short: 'Quad EFCS', layer: 1, primaryBus: 'b1553_efcs', pos: [2.2, 0.05, 0.0], rt: 2, powerDraw: 16, prov: 'pub', role: 'Digital Fly-by-Wire flight control computers driving blown flaps & spoilers.' },
    { id: 'fadec', name: '4× PW2040 Turbofan FADECs', short: '4× PW2040', layer: 1, primaryBus: 'a429_eng', pos: [0.4, 0.35, 2.7], rt: 5, powerDraw: 12, prov: 'pub', role: 'Quad turbofan EPR/N1 thrust reverser & fuel control over ARINC 429.' },
    { id: 'cockpit', name: '2× HUD + 4× MFD Flight Deck', short: 'HUD / MFDs', layer: 3, primaryBus: 'gbe_mis', pos: [5.4, 0.55, 0.0], powerDraw: 14, prov: 'pub', role: 'Two-pilot + loadmaster glass cockpit with dual holographic HUDs.' },
    { id: 'wxradar', name: 'AN/APS-133 Weather / Mapping', short: 'APS-133 Rdr', layer: 2, primaryBus: 'a818_hud', pos: [6.4, -0.15, 0.0], powerDraw: 14, prov: 'pub', role: 'Nose weather/ground-mapping radar + enhanced vision video over fiber.' },
    { id: 'laircm', name: 'AN/AAQ-24 LAIRCM Laser DIRCM', short: 'LAIRCM', layer: 1, primaryBus: 'b1553_efcs', pos: [-5.6, 0.5, 0.0], rt: 11, powerDraw: 15, prov: 'pub', role: 'Missile warning sensors and laser jammer turrets protecting the airframe.' },
    { id: 'satcom', name: 'Ka/Ku SATCOM + Link 16', short: 'SATCOM', layer: 3, primaryBus: 'gbe_mis', pos: [0.8, 1.45, 0.0], powerDraw: 12, prov: 'pub', role: 'Global beyond-LOS strategic command & FANS 1/A datalink.' },
  ],
  buses: [
    { id: 'b1553_efcs', name: 'Quad EFCS MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['mc', 'efcs', 'laircm'] },
    { id: 'a429_eng', name: 'PW2040 FADEC & CNS ARINC 429', protocol: 'ARINC429', layer: 1, redundant: false, nodes: ['fadec', 'mc', 'cockpit'] },
    { id: 'gbe_mis', name: 'Mission / SATCOM GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['mc', 'cockpit', 'satcom'] },
    { id: 'a818_hud', name: 'HUD / Radar Optical Link', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['wxradar', 'cockpit'] },
  ],
  messages: [
    {
      id: 'c17_efcs', name: 'Quad EFCS Surface Vote', bus: 'b1553_efcs', src: 'mc', dst: ['efcs'], periodMs: 95,
      gatewayForward: { viaNode: 'mc', toBus: 'gbe_mis', toDst: ['cockpit'] },
      build: (pl) => ({
        rt: 2, tr: 0, sa: 1,
        dataWords: [packU16(pl.pitch, 10, 90), packU16(pl.roll, 10, 90), packU16(pl.collective, 10), 0x4444],
        summary: `4-Channel Vote OK · Pitch ${pl.pitch}° · Blown Flaps ${Math.round(pl.collective * 0.4)}°`,
        signals: {
          attitude: { label: 'EFCS 4-Ch Vote', value: pl.pitch, formatted: `4/4 OK (P ${pl.pitch}° R ${pl.roll}°)`, unit: '' },
          alt: { label: 'Baro Altitude', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
        },
      }),
    },
    {
      id: 'c17_pw2040', name: '4× PW2040 EPR / N1 Telemetry', bus: 'a429_eng', src: 'fadec', dst: ['mc', 'cockpit'], periodMs: 130,
      build: (pl) => ({
        labelOctal: 0o340, sdi: 0, bnrValue: Math.round(pl.engineRpm * 10), ssm: 3,
        summary: `4× PW2040 N1 ${pl.engineRpm.toFixed(0)}% · IAS ${Math.round(pl.airspeedKt)} kt · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          rpm: { label: 'PW2040 N1 (A429)', value: pl.engineRpm, formatted: `${pl.engineRpm.toFixed(0)}% ×4`, unit: '%' },
          speed: { label: 'Airspeed (IAS)', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
          fuel: { label: 'Fuel Reserve', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'c17_laircm', name: 'LAIRCM Missile Defense', bus: 'b1553_efcs', src: 'laircm', dst: ['mc'], periodMs: 260,
      build: () => ({
        rt: 11, tr: 1, sa: 4, dataWords: [0x0101, 0x0000],
        summary: '3× Laser Turrets Ready · 0 IR Plumes',
        signals: { ase: { label: 'LAIRCM DIRCM', value: 'READY', formatted: '3× LASER READY', unit: '' } },
      }),
    },
    {
      id: 'c17_wx', name: 'APS-133 Weather / Terrain Video', bus: 'a818_hud', src: 'wxradar', dst: ['cockpit'], periodMs: 180, requiresRadar: true,
      build: () => ({
        objectId: 0x11, streamName: 'APS-133 / HUD Video', resolution: '1280×1024 @ 60Hz',
        summary: 'HUD Symbology + Weather Sweep 3.19 Gbps',
        signals: { flir: { label: 'HUD / Radar FO', value: 'OK', formatted: 'APS-133 60Hz OK', unit: '' } },
      }),
    },
    {
      id: 'c17_satcom', name: 'Global SATCOM / FANS 1/A', bus: 'gbe_mis', src: 'satcom', dst: ['cockpit', 'mc'], periodMs: 300,
      build: (pl) => ({
        vlan: 10, pcp: 5, service: 'SATCOM.Mobility.C2',
        summary: `Ka-Band Locked · HDG ${Math.round(pl.headingDeg)}° · AMC C2 Connected`,
        signals: {
          hdg: { label: 'True Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          datalink: { label: 'SATCOM / Link 16', value: 'LOCK', formatted: 'AMC C2 LOCK', unit: '' },
        },
      }),
    },
  ],
  controls: makeStandardAirControls(),
  faults: makeCommonFaults({ has1553: true, hasCan: false, hasGbe: true, has818: true, has1760: false }),
  scenarios: [
    {
      id: 'c17_efcs_failover',
      name: 'EFCS Bus A Cut & Generator Load Shedding',
      summary: 'Test redundant fly-by-wire Bus B failover and MIL-STD-704E 360 kVA generator shedding.',
      steps: [
        { title: 'Cut EFCS 1553B Bus A', text: 'The quad-redundant EFCS immediately continues on Bus B with zero flight-control interruption.', tab: 'log', action: (s) => { s.repairAllFaults(); s.toggleFault('cut_1553_a', true); } },
        { title: 'Lose Main IDG Generator', text: 'Watch Wire & Timing: MIL-STD-704E sheds non-essential Layer 2/3 mission loads to protect EFCS and PW2040 FADECs.', tab: 'wire', action: (s) => s.toggleFault('gen_fail', true) },
        { title: 'Start APU to Restore Full Bus', text: 'Enabling the APU restores power margin and brings SATCOM & HUD radar back online.', tab: 'display', action: (s) => s.setControl('apuOn', true) },
        { title: 'Repair All', text: 'All 4× 90 kVA IDGs and dual 1553B channels restored.', tab: 'controls', action: (s) => { s.setControl('apuOn', false); s.repairAllFaults(); } },
      ],
    },
  ],
});

// ── 3. C-130J SUPER HERCULES ─────────────────────────────────────────────────
registerVehiclePack({
  id: 'c130j',
  name: 'C-130J Super Hercules',
  shortName: 'C-130J',
  domain: 'air',
  category: 'Tactical Airlift / Gunship',
  modelType: 'c130j',
  cruiseKt: 348,
  defaultStores: 6,
  architecture: 'Dual MIL-STD-1553B Mission Computers + AE 2100D3 FADECs + Roll-On/Roll-Off GbE Mission Pallet',
  datalinks: ['Link 16', 'ROVER Full-Motion Video', 'SADL', 'MUOS / Ka SATCOM'],
  power: { standard: 'MIL-STD-704F', railLabel: '4× 60 kVA Generators + Mission Pallet Bus', unit: 'kVA', capacity: 240, baseLoad: 78, radarDraw: 18 },
  variants: [
    { id: 'c130j_30', name: 'C-130J-30 Stretched Airlifter', role: 'Tactical Airlift', deltaNote: 'Dual 1553B mission computers, 4× AE 2100D3 FADECs, ARINC 429 CNS/ATM, dual HUD.' },
    {
      id: 'ac130j', name: 'AC-130J Ghostrider Gunship', role: 'Precision Strike / CAS',
      deltaNote: 'Hot-adds Battle Management System (BMS) GbE pallet, dual MX-20 EO/IR turrets, and MIL-STD-1760E SDB/Griffin/105mm Fire Control bus!',
      powerOverride: { capacity: 280, baseLoad: 112, radarDraw: 26 },
      addNodes: [
        { id: 'bms', name: 'Precision Strike BMS Pallet', short: 'BMS Pallet', layer: 3, primaryBus: 'gbe_pallet', pos: [-0.8, 0.15, 0.0], powerDraw: 18, prov: 'pub', role: 'Roll-on/roll-off Fire Control Officer console fusing EO/IR, ROVER, and weapons.' },
        { id: 'gun105', name: '105mm / 30mm / SDB 1760E FCS', short: '1760E FCS', layer: 2, primaryBus: 'b1760_wpn', pos: [-2.4, -0.25, -1.1], rt: 18, powerDraw: 14, prov: 'pub', role: 'MIL-STD-1760E stores & side-firing gun ballistic interface.' },
      ],
      addBuses: [
        { id: 'b1760_wpn', name: 'Ghostrider MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['mc', 'gun105'] },
      ],
      addMessages: [
        {
          id: 'ac130_1760', name: 'GBU-39 SDB / 105mm Ballistic', bus: 'b1760_wpn', src: 'mc', dst: ['gun105'], periodMs: 200,
          build: (pl) => ({
            station: 18, sa: 15, storeType: 'GBU-39 SDB',
            headerWord: pl.masterArm ? 0xC105 : 0xC100,
            payloadWords: [pl.storesRemaining, packU16(pl.altitudeFt, 1), packU16(pl.headingDeg, 10)],
            summary: `GBU-39 SDB ×${pl.storesRemaining} + 105mm Soln · ${pl.masterArm ? 'ARMED' : 'SAFE'}`,
            signals: { stores: { label: '1760E Weapons', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× SDB (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
          }),
        },
      ],
    },
    { id: 'mc130j', name: 'MC-130J Commando II', role: 'SOF Tanker / Infiltration', deltaNote: 'Adds terrain-following radar mode & aerial refueling pod telemetry on 1553B.' },
    { id: 'hc130j', name: 'HC-130J Combat King II', role: 'CSAR / Personnel Recovery', deltaNote: 'Adds ELTA multi-mode surface search radar & CSAR mission pallet.' },
  ],
  nodes: [
    { id: 'mc', name: 'Dual Mission Computer (MC)', short: 'Mission Comp', layer: 1, isController: true, primaryBus: 'b1553_core', pos: [3.6, 0.25, 0.0], rt: 0, powerDraw: 11, prov: 'pub', role: 'Dual 1553B Bus Controller + civil/military gateway.' },
    { id: 'fadec', name: '4× AE 2100D3 Turboprop FADEC', short: '4× AE2100', layer: 1, primaryBus: 'b1553_core', pos: [0.9, 0.65, 2.5], rt: 4, powerDraw: 10, prov: 'pub', role: '6-blade Dowty prop pitch & 4,637 shp turboprop digital control.' },
    { id: 'cns', name: 'CNS/ATM + Dual EGI (A429)', short: 'CNS / EGI', layer: 1, primaryBus: 'a429_cns', pos: [4.5, -0.2, -0.45], rt: 6, powerDraw: 5, prov: 'pub', role: 'Civil ICAO airspace navigation, TCAS II, Mode 5 IFF.' },
    { id: 'cockpit', name: 'Dual HUD + 4× HDD Cockpit', short: 'HUD / HDD', layer: 3, primaryBus: 'gbe_pallet', pos: [4.8, 0.55, 0.0], powerDraw: 11, prov: 'pub', role: 'Two-pilot glass flight deck.' },
    { id: 'eoir', name: 'AN/APN-241 Radar & MX-20 EO/IR', short: 'APN-241/EOIR', layer: 2, primaryBus: 'a818_sens', pos: [5.6, -0.25, 0.0], powerDraw: 12, prov: 'pub', role: 'High-res ground mapping radar + multi-spectral EO/IR turret.' },
    { id: 'comms', name: 'Link 16 / ROVER / SATCOM', short: 'ROVER/L16', layer: 3, primaryBus: 'gbe_pallet', pos: [-2.6, 0.95, 0.0], powerDraw: 10, prov: 'pub', role: 'Off-board tactical datalink & JTAC ROVER FMV downlink.' },
  ],
  buses: [
    { id: 'b1553_core', name: 'Core Avionics MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['mc', 'fadec'] },
    { id: 'a429_cns', name: 'CNS/ATM ARINC 429', protocol: 'ARINC429', layer: 1, redundant: false, nodes: ['cns', 'mc', 'cockpit'] },
    { id: 'gbe_pallet', name: 'Mission Pallet GbE Backbone', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['mc', 'cockpit', 'comms'] },
    { id: 'a818_sens', name: 'MX-20 / Radar ARINC 818', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['eoir', 'cockpit', 'mc'] },
  ],
  messages: [
    {
      id: 'c130_fadec', name: 'AE 2100D3 Prop/Torque', bus: 'b1553_core', src: 'fadec', dst: ['mc'], periodMs: 115,
      gatewayForward: { viaNode: 'mc', toBus: 'gbe_pallet', toDst: ['cockpit'] },
      build: (pl) => ({
        rt: 4, tr: 1, sa: 3, dataWords: [packU16(pl.torquePct, 10), packU16(pl.engineRpm, 10), packU16(pl.fuelPct, 10)],
        summary: `4× AE2100 TRQ ${pl.torquePct.toFixed(0)}% · Prop 1020 RPM · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          torque: { label: 'Prop Torque', value: pl.torquePct, formatted: `${pl.torquePct.toFixed(0)}% ×4`, unit: '%' },
          rpm: { label: 'Prop RPM', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm * 10.2)} RPM`, unit: '' },
          fuel: { label: 'Fuel Quantity', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'c130_cns', name: 'CNS/ATM Alt & Airspeed', bus: 'a429_cns', src: 'cns', dst: ['mc', 'cockpit'], periodMs: 140,
      build: (pl) => ({
        labelOctal: 0o204, sdi: 1, bnrValue: Math.round(pl.altitudeFt), ssm: 3,
        summary: `ALT ${Math.round(pl.altitudeFt)} ft · IAS ${Math.round(pl.airspeedKt)} kt · Mode 5 IFF OK`,
        signals: {
          alt: { label: 'Altitude (A429)', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
          speed: { label: 'Airspeed', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
          hdg: { label: 'Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'c130_eoir', name: 'MX-20 / APN-241 Video', bus: 'a818_sens', src: 'eoir', dst: ['cockpit'], periodMs: 165, requiresRadar: true,
      build: () => ({
        objectId: 0x20, streamName: 'MX-20 EO/IR + APN-241', resolution: '1920×1080 @ 60Hz',
        summary: 'High-Def EO/IR + Ground Mapping Radar Stream',
        signals: { flir: { label: 'MX-20 Fiber', value: 'OK', formatted: '1080p60 OPTICAL', unit: '' } },
      }),
    },
    {
      id: 'c130_rover', name: 'ROVER JTAC Downlink', bus: 'gbe_pallet', src: 'comms', dst: ['cockpit', 'mc'], periodMs: 280,
      build: () => ({
        vlan: 25, pcp: 5, service: 'ROVER.JTAC.C2',
        summary: 'JTAC 9-Line Sync · Link 16 Active',
        signals: { datalink: { label: 'ROVER / Link 16', value: 'SYNC', formatted: 'JTAC SYNC OK', unit: '' } },
      }),
    },
  ],
  controls: makeStandardAirControls(),
  faults: makeCommonFaults({ has1553: true, hasCan: false, hasGbe: true, has818: true, has1760: true }),
  scenarios: [
    {
      id: 'c130_gunship_kit',
      name: 'AC-130J Ghostrider Pallet & 1760E Stores Check',
      summary: 'Inspect how the roll-on/roll-off Mission Pallet & MIL-STD-1760E stores bus stay isolated from the core AE 2100D3 flight bus.',
      steps: [
        { title: 'Switch to AC-130J Ghostrider Variant', text: 'Notice the Battle Management System pallet (Layer 3) and MIL-STD-1760E Weapons FCS (Layer 2) dynamically join the 3D harness!', tab: 'controls', action: (s, app) => app.selectVariant('ac130j') },
        { title: 'Arm Weapons & Inspect Word 31 Checksum', text: 'Master Arm enabled — click any red 1760E row in the Bus Log to verify its Word 31 two’s-complement stores checksum and safety interlocks.', tab: 'log', action: (s) => { s.setControl('masterArm', true); s.triggerEventMessage('ac130_1760'); } },
        { title: 'Fail Mission Pallet GbE Switch', text: 'Even if the roll-on BMS pallet switch fails, core 1553B prop/engine control and ARINC 429 flight navigation continue without a glitch.', tab: 'wire', action: (s) => s.toggleFault('gbe_switch', true) },
        { title: 'Restore Nominal', text: 'All systems nominal.', tab: 'display', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});

// ── 4. CH-47 CHINOOK ─────────────────────────────────────────────────────────
registerVehiclePack({
  id: 'ch47',
  name: 'CH-47 Chinook',
  shortName: 'CH-47F',
  domain: 'air',
  category: 'Heavy-Lift Tandem Rotor',
  modelType: 'ch47',
  cruiseKt: 160,
  defaultStores: 0,
  architecture: 'CAAS Open Flight Deck + Dual-Redundant MIL-STD-1553B DAFCS Tandem-Rotor Phase Control',
  datalinks: ['Link 16 (MIDS-JTRS)', 'JBCP / BFT', 'MUOS UHF SATCOM', 'SINCGARS / HaveQuick'],
  power: { standard: 'MIL-STD-704F', railLabel: '2× 40 kVA Generators (115V 400Hz) + APU', unit: 'kVA', capacity: 80, baseLoad: 26, radarDraw: 10 },
  variants: [
    { id: 'ch47f', name: 'CH-47F Block II', role: 'Heavy-Lift Cargo / Sling Load', deltaNote: 'DAFCS tandem-rotor 1553B, dual T55-GA-714A FADECs, CAAS 5× MFD GbE cockpit.' },
    {
      id: 'mh47g', name: 'MH-47G Block II (160th SOAR)', role: 'Special Operations Heavy Assault',
      deltaNote: 'Adds AN/APQ-187 Silent Knight TF/TA radar ARINC 818 fiber node, aerial refueling probe, and enhanced DIRCM.',
      powerOverride: { capacity: 100, baseLoad: 34, radarDraw: 14 },
      addNodes: [
        { id: 'tfradar', name: 'AN/APQ-187 Silent Knight TF/TA', short: 'APQ-187', layer: 2, primaryBus: 'a818_flir', pos: [5.4, -0.2, 0.45], powerDraw: 9, prov: 'pub', role: 'All-weather nap-of-the-earth Terrain-Following radar over ARINC 818 fiber.' },
      ],
      addMessages: [
        {
          id: 'mh47_tf', name: 'Silent Knight NOE Sweep', bus: 'a818_flir', src: 'tfradar', dst: ['caas', 'mc'], periodMs: 145, requiresRadar: true,
          build: (pl) => ({
            objectId: 0x47, streamName: 'APQ-187 TF/TA', resolution: '1024×1024 Ku-Band',
            summary: `NOE Radar Alt ${Math.round(pl.altitudeFt)}ft · Obstacle Cue OK`,
            signals: { tfClear: { label: 'TF Radar', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft NOE`, unit: 'ft' } },
          }),
        },
      ],
    },
    { id: 'ch47_er', name: 'CH-47F Extended Range', role: 'Long-Range Heavy Lift', deltaNote: 'Doubled internal fuel tanks + long-range SATCOM.' },
  ],
  nodes: [
    { id: 'mc', name: 'Dual Mission Computer / BC', short: 'MC / BC', layer: 1, isController: true, primaryBus: 'b1553_dafcs', pos: [3.8, 0.25, 0.0], rt: 0, powerDraw: 6, prov: 'pub', role: 'Dual 1553B Bus Controller coordinating DAFCS and CAAS.' },
    { id: 'dafcs', name: 'Dual DAFCS Tandem-Rotor FCC', short: 'DAFCS', layer: 1, primaryBus: 'b1553_dafcs', pos: [2.0, 0.65, 0.0], rt: 2, powerDraw: 6, prov: 'pub', role: 'Differential collective & cyclic control for counter-rotating tandem rotors.' },
    { id: 't55', name: '2× T55-GA-714A FADECs', short: 'T55 FADEC', layer: 1, primaryBus: 'b1553_dafcs', pos: [-4.1, 0.85, 0.0], rt: 4, powerDraw: 5, prov: 'pub', role: 'Dual aft-pylon 4,733 shp turboshaft engine & combiner-gearbox telemetry.' },
    { id: 'egi', name: 'Dual EGI GPS/INS (A429)', short: 'EGI PNT', layer: 1, primaryBus: 'a429_nav', pos: [4.5, -0.2, -0.45], rt: 6, powerDraw: 3, prov: 'pub', role: 'Precision hover-hold INS/GPS feeding DAFCS & CAAS.' },
    { id: 'caas', name: 'CAAS 5× MFD Cockpit', short: 'CAAS 5×MFD', layer: 3, primaryBus: 'gbe_caas', pos: [4.8, 0.5, 0.0], powerDraw: 9, prov: 'pub', role: 'Common Avionics Architecture System switched GbE cockpit.' },
    { id: 'flir', name: 'Nose FLIR Turret', short: 'FLIR', layer: 2, primaryBus: 'a818_flir', pos: [5.5, -0.35, 0.0], powerDraw: 6, prov: 'pub', role: 'Brownout landing EO/IR turret on ARINC 818 optical fiber.' },
    { id: 'link16', name: 'Link 16 / JBCP / SATCOM', short: 'Link 16', layer: 3, primaryBus: 'gbe_caas', pos: [-1.0, 1.05, 0.0], powerDraw: 6, prov: 'pub', role: 'Tactical battle command & blue force tracking.' },
  ],
  buses: [
    { id: 'b1553_dafcs', name: 'DAFCS / T55 MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, nodes: ['mc', 'dafcs', 't55'] },
    { id: 'a429_nav', name: 'EGI / Hover-Hold ARINC 429', protocol: 'ARINC429', layer: 1, redundant: false, nodes: ['egi', 'mc', 'caas'] },
    { id: 'gbe_caas', name: 'CAAS Mission GbE', protocol: 'GBE', layer: 3, redundant: false, rateGbps: 1, nodes: ['mc', 'caas', 'link16'] },
    { id: 'a818_flir', name: 'FLIR / Brownout ARINC 818', protocol: 'ARINC818', layer: 2, redundant: false, rateGbps: 3.1875, nodes: ['flir', 'caas', 'mc'] },
  ],
  messages: [
    {
      id: 'ch47_t55', name: 'T55 Aft Engine / Rotor Sync', bus: 'b1553_dafcs', src: 't55', dst: ['mc', 'dafcs'], periodMs: 115,
      gatewayForward: { viaNode: 'mc', toBus: 'gbe_caas', toDst: ['caas'] },
      build: (pl) => ({
        rt: 4, tr: 1, sa: 2, dataWords: [packU16(pl.torquePct, 10), packU16(pl.engineRpm, 10), packU16(pl.fuelPct, 10)],
        summary: `2× T55 TRQ ${pl.torquePct.toFixed(0)}% · Tandem Sync 225 RPM · Fuel ${pl.fuelPct.toFixed(0)}%`,
        signals: {
          torque: { label: 'Tandem Torque', value: pl.torquePct, formatted: `${pl.torquePct.toFixed(0)}%`, unit: '%' },
          rpm: { label: 'Rotor Nr Sync', value: pl.engineRpm, formatted: `${pl.engineRpm.toFixed(0)}%`, unit: '%' },
          fuel: { label: 'Fuel Quantity', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'ch47_dafcs', name: 'DAFCS Hover-Hold Actuator Cmd', bus: 'b1553_dafcs', src: 'mc', dst: ['dafcs'], periodMs: 100,
      build: (pl) => ({
        rt: 2, tr: 0, sa: 1, dataWords: [packU16(pl.collective, 10), packU16(pl.pitch, 10, 90), packU16(pl.roll, 10, 90)],
        summary: `Fwd/Aft Diff Coll ${pl.collective}% · Pitch ${pl.pitch}°`,
        signals: { attitude: { label: 'DAFCS Trim', value: pl.pitch, formatted: `P ${pl.pitch}° / R ${pl.roll}°`, unit: '' } },
      }),
    },
    {
      id: 'ch47_egi', name: 'EGI Precision Alt / Speed', bus: 'a429_nav', src: 'egi', dst: ['mc', 'caas'], periodMs: 140,
      build: (pl) => ({
        labelOctal: 0o203, sdi: 0, bnrValue: Math.round(pl.altitudeFt), ssm: 3,
        summary: `ALT ${Math.round(pl.altitudeFt)} ft · IAS ${Math.round(pl.airspeedKt)} kt`,
        signals: {
          alt: { label: 'Altitude (A429)', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
          speed: { label: 'Airspeed', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
          hdg: { label: 'Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'ch47_flir', name: 'Brownout FLIR Video', bus: 'a818_flir', src: 'flir', dst: ['caas'], periodMs: 165, requiresRadar: true,
      build: () => ({
        objectId: 0x08, streamName: 'Brownout FLIR', resolution: '1280×1024 @ 60Hz',
        summary: 'Uncompressed Brownout Landing Video',
        signals: { flir: { label: 'FLIR Fiber', value: 'OK', formatted: '3.19 Gbps OK', unit: '' } },
      }),
    },
  ],
  controls: makeStandardAirControls(),
  faults: makeCommonFaults({ has1553: true, hasCan: false, hasGbe: true, has818: true, has1760: false }),
  scenarios: [
    {
      id: 'ch47_tandem_failover',
      name: 'DAFCS 1553B Failover & Brownout Fiber Loss',
      summary: 'Verify tandem-rotor DAFCS resilience across Bus A cut and FLIR fiber loss.',
      steps: [
        { title: 'Cut DAFCS Bus A', text: 'T55 aft-pylon FADEC and DAFCS immediately continue over Bus B.', tab: 'log', action: (s) => { s.repairAllFaults(); s.toggleFault('cut_1553_a', true); } },
        { title: 'Cut Brownout FLIR Fiber', text: 'Layer 2 optical link goes dark while Layer 1 DAFCS & EGI hover-hold remain intact.', tab: 'display', action: (s) => s.toggleFault('fiber_cut', true) },
        { title: 'Recover All', text: 'Full tandem-rotor avionics nominal.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});
