// Companion Explorer Vehicle Packs (Ported cleanly without modifying original repos):
//   1. Eurofighter Typhoon (STANAG 3910 EFAbus · Quad 1553B FCS · MIL-STD-1760E · ARINC 429)
//   2. F-35 Lightning II (SAE AS5643 / IEEE 1394b Self-Healing VSN · Dual-Switch 2GFC · MIL-STD-1760E)
//   3. Ford Ranger Wildtrak PX2/PX3 (ISO 11898 11-bit HS-CAN1/2/3 + MS-CAN + GWM Gateway Forwarding)

import { registerVehiclePack } from '../core/pack_registry.js';
import { computeWarnings } from '../core/warnings.js';
import { packU16, clamp, makeStandardAirControls, markDump, dumpDrained, dumpPeakRose, showSilentFrame, silentFrameShown } from './shared.js';

// ── 10. EUROFIGHTER TYPHOON ──────────────────────────────────────────────────
registerVehiclePack({
  id: 'typhoon',
  name: 'Eurofighter Typhoon',
  shortName: 'Typhoon',
  domain: 'air',
  category: '4.5-Gen Swing-Role Fighter',
  modelType: 'typhoon',
  cruiseKt: 520,
  defaultStores: 8,
  criticalSignals: ['attitude', 'rpm', 'torque', 'fuel'],
  architecture: 'STANAG 3910 (EFAbus 1M LS + 20M Optical Star) · Quad-Redundant 1553B FCS · MIL-STD-1760E SMS · ARINC 429 UCS',
  datalinks: ['MIDS / Link 16', 'STANAG 3910 Optical Star', 'HaveQuick II / Saturn', 'Mode 5 IFF'],
  power: { standard: 'MIL-STD-704E', railLabel: '2× 55 kVA IDGs (115V 400Hz) + 28V DC + APU', unit: 'kVA', capacity: 110, baseLoad: 24, radarDraw: 14 },
  variants: [
    {
      id: 'tranche3a', name: 'Tranche 3A (P3E)', role: 'Swing-Role Air Dominance / Strike',
      deltaNote: 'Captor-M radar, PIRATE IRST, Praetorian DASS, dual STANAG 3910 optical star couplers, quad 1553B FCS, 13-pylon 1760E Meteor/Brimstone.',
    },
    {
      id: 'tranche4_ecrs', name: 'Tranche 4 Quadriga (ECRS AESA)', role: 'Next-Gen AESA Electronic Attack',
      deltaNote: 'Upgrades nose radar to ECRS Mk1/Mk2 Wideband AESA with electronic attack bursts over high-speed STANAG 3910 & upgraded 140 kVA cooling/power.',
      powerOverride: { capacity: 140, baseLoad: 28, radarDraw: 20 },
      addNodes: [
        { id: 'ecrs', name: 'ECRS Mk2 Wideband AESA + EA', short: 'ECRS AESA', layer: 2, primaryBus: 'efa_atk', pos: [4.85, -0.05, 0.25], rt: 3, powerDraw: 14, prov: 'pub', role: 'Mechanically repositioned wideband AESA radar + high-power jamming.' },
      ],
      addMessages: [
        {
          id: 'ty_ecrs', name: 'ECRS AESA Multi-Target Track', bus: 'efa_atk', src: 'ecrs', dst: ['ac', 'mhdd'], periodMs: 115, requiresRadar: true,
          build: (pl) => ({
            lsRt: 3, lsSa: 22, hsWordCount: 128, hsFc: 0x06, hsDa: 0x01, hsSa: 0x03,
            hsWords: [0xEC02, 0x0018, packU16(pl.headingDeg, 10), 0xBEEF],
            summary: `ECRS AESA 20M Burst (128W) · 24 Air Tracks · EA Standby`,
            signals: { flir: { label: 'ECRS AESA / PIRATE', value: '24 TRK', formatted: 'ECRS 24 TRACKS', unit: '' } },
          }),
        },
      ],
    },
    {
      id: 'twin_seat', name: 'Typhoon T3 Two-Seat', role: 'Operational Conversion / Back-Seat WSO',
      deltaNote: 'Adds aft-cockpit 3× MHDD mirror node on STANAG 3910 optical star.',
      addNodes: [
        { id: 'aft_mhdd', name: 'Aft Cockpit 3× MHDD Mirror', short: 'Aft MHDD', layer: 2, primaryBus: 'efa_atk', pos: [1.45, 0.55, 0.0], rt: 12, powerDraw: 5, prov: 'pub', role: 'Rear instructor / WSO multi-function head-down display suite.' },
      ],
    },
  ],
  nodes: [
    { id: 'ac', name: 'Attack Computer (EFAbus BC)', short: 'Attack Comp', layer: 2, isController: true, primaryBus: 'efa_atk', pos: [2.1, 0.05, 0.0], rt: 0, powerDraw: 8, prov: 'pub', role: 'STANAG 3910 Bus Controller fusing Captor radar, PIRATE IRST, DASS & MIDS.' },
    { id: 'fcc', name: 'Quad-Redundant FCS (4× FCC)', short: 'Quad FCS', layer: 1, isController: true, primaryBus: 'b1553_fcs', pos: [0.6, -0.1, 0.0], rt: 1, powerDraw: 7, prov: 'pub', role: 'Carefree-handling fly-by-wire driving active canards & delta flaperons.' },
    { id: 'ej200', name: '2× EJ200 DECU (Afterburning)', short: '2× EJ200', layer: 1, primaryBus: 'b1553_fcs', pos: [-3.2, -0.05, 0.0], rt: 4, powerDraw: 5, prov: 'pub', role: 'Twin 90 kN turbofan digital engine control units & fuel scheduling.' },
    { id: 'captor', name: 'Captor Radar + PIRATE IRST', short: 'Captor/IRST', layer: 2, primaryBus: 'efa_atk', pos: [4.6, -0.05, 0.0], rt: 5, powerDraw: 11, prov: 'pub', role: 'Long-range pulse-Doppler radar + passive IRST streaming 20 Mbps optical bursts.' },
    { id: 'dass', name: 'Praetorian DASS (EW / Towed Decoy)', short: 'DASS EW', layer: 2, primaryBus: 'efa_atk', pos: [-2.1, 0.1, 2.8], rt: 8, powerDraw: 7, prov: 'pub', role: 'Wingtip ESM/ECM pods, missile approach warners, and towed radar decoy.' },
    { id: 'acs', name: 'Armament Control System (1760E)', short: 'ACS 1760E', layer: 2, primaryBus: 'b1760_sms', pos: [-0.8, -0.45, 0.0], rt: 14, powerDraw: 6, prov: 'pub', role: '13-station MIL-STD-1760E stores bus for Meteor, ASRAAM, Storm Shadow.' },
    { id: 'ucs', name: 'Utilities Control & Fuel (A429)', short: 'UCS / Fuel', layer: 1, primaryBus: 'a429_ucs', pos: [-1.2, 0.35, -0.45], powerDraw: 4, prov: 'pub', role: 'Fuel gauging, ECS, landing gear & twin-engine fuel transfer over ARINC 429.' },
    { id: 'mhdd', name: '3× MHDD + HUD + Striker HMSS', short: 'HUD / MHDD', layer: 2, primaryBus: 'efa_atk', pos: [2.75, 0.55, 0.0], rt: 2, powerDraw: 7, prov: 'pub', role: 'Wide-angle HUD, 3× colour head-down displays, and Striker II helmet.' },
  ],
  buses: [
    { id: 'efa_atk', name: 'Attack STANAG 3910 (EFAbus)', protocol: 'STANAG3910', layer: 2, redundant: true, nodes: ['ac', 'captor', 'dass', 'mhdd', 'acs'] },
    { id: 'b1553_fcs', name: 'Quad FCS / EJ200 MIL-STD-1553B', protocol: '1553B', layer: 1, redundant: true, backupBc: 'ac', nodes: ['fcc', 'ej200', 'ac'] },
    { id: 'b1760_sms', name: 'Armament MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['acs', 'ac'] },
    { id: 'a429_ucs', name: 'Utilities & Fuel ARINC 429', protocol: 'ARINC429', layer: 1, redundant: false, nodes: ['ucs', 'fcc', 'mhdd'] },
  ],
  messages: [
    {
      id: 'ty_sync_fcs', name: 'FCS 10 Hz BCAST Sync (MC17)', bus: 'b1553_fcs', src: 'fcc', dst: ['ej200', 'ac'], periodMs: 100, isBroadcast: true,
      build: () => ({ xfer: 'BCAST', mc: 17, dataWords: [0], summary: 'Major-frame synchronise (mode code 17)' }),
    },
    {
      id: 'ty_sync_efa', name: 'EFAbus 10 Hz BCAST Sync (MC17)', bus: 'efa_atk', src: 'ac', dst: ['captor', 'dass', 'mhdd', 'acs'], periodMs: 100, isBroadcast: true,
      build: () => ({ xfer: 'BCAST', mc: 17, dataWords: [0], summary: 'Major-frame synchronise (mode code 17)' }),
    },
    {
      id: 'ty_sync_1760', name: 'Stores 10 Hz BCAST Sync (MC17)', bus: 'b1760_sms', src: 'ac', dst: ['acs'], periodMs: 100, isBroadcast: true,
      build: () => ({ xfer: 'BCAST', mc: 17, dataWords: [0], summary: 'Major-frame synchronise (mode code 17)' }),
    },
    {
      id: 'ty_fcs', name: 'Quad FCS Canard / Flaperon Law', bus: 'b1553_fcs', src: 'fcc', dst: ['ej200', 'ac'], periodMs: 90,
      build: (pl) => ({
        rt: 4, tr: 0, sa: 1, xfer: 'BC_RT', dataWords: [packU16(pl.pitch, 10, 90), packU16(pl.roll, 10, 90), packU16(pl.airspeedKt, 10), 0x4444],
        summary: `4-Ch Carefree FCS · Canard Pitch ${pl.pitch}° Roll ${pl.roll}° · ${Math.round(pl.airspeedKt)} kt`,
        signals: {
          attitude: { label: 'Quad FCS Canards', value: pl.pitch, formatted: `4/4 OK (P ${pl.pitch}° R ${pl.roll}°)`, unit: '' },
          speed: { label: 'Airspeed (IAS)', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
        },
      }),
    },
    {
      id: 'ty_ej200', name: '2× EJ200 Thrust / Reheat DECU', bus: 'b1553_fcs', src: 'ej200', dst: ['fcc', 'ac'], periodMs: 115,
      build: (pl) => ({
        rt: 4, tr: 1, sa: 2, xfer: 'RT_BC', dataWords: [packU16(pl.engineRpm, 10), packU16(pl.torquePct, 10), pl.throttle > 85 ? 0x00FF : 0x0000],
        summary: `2× EJ200 N2 ${pl.engineRpm.toFixed(0)}% · ${pl.throttle > 85 ? 'REHEAT ON' : 'DRY MIL'}`,
        signals: {
          rpm: { label: '2× EJ200 N2', value: pl.engineRpm, formatted: `${pl.engineRpm.toFixed(0)}% ${pl.throttle > 85 ? 'AB' : 'MIL'}`, unit: '%' },
          torque: { label: 'Throttle Demand', value: pl.throttle, formatted: `${pl.throttle}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'ty_fcs_rt_rt', name: 'FCS → EJ200 Thrust Demand (RT-to-RT)', bus: 'b1553_fcs', src: 'fcc', dst: ['ej200'], periodMs: 100,
      build: (pl) => ({
        rt: 4, rt2: 1, sa: 3, sa2: 4, xfer: 'RT_RT',
        dataWords: [packU16(pl.throttle, 10), packU16(pl.torquePct, 10)],
        summary: `FCS → DECU thrust demand · ${pl.throttle}%`,
      }),
    },
    {
      id: 'ty_maint_dump', name: 'FCS Maintenance Dump (32 words)', bus: 'b1553_fcs', src: 'fcc', dst: ['ej200'], isEvent: true,
      build: () => ({
        rt: 4, tr: 0, sa: 30, xfer: 'BC_RT',
        dataWords: Array.from({ length: 32 }, (_, i) => (0x1000 + i) & 0xFFFF),
        summary: 'Aperiodic maintenance dump · 32 data words',
      }),
    },
    {
      id: 'ty_efa_radar', name: 'Captor / PIRATE 20M Optical Burst', bus: 'efa_atk', src: 'captor', dst: ['ac', 'mhdd'], periodMs: 130, requiresRadar: true,
      build: (pl) => ({
        lsRt: 5, lsSa: 26, hsWordCount: 64, hsFc: 0x04, hsDa: 0x01, hsSa: 0x05,
        hsWords: [0x3910, 0x000C, packU16(pl.headingDeg, 10), packU16(pl.altitudeFt, 1)],
        summary: `1553B LS → 20 Mbps Optical Burst (64W) · 12 Tracks`,
        signals: {
          flir: { label: 'Captor / PIRATE', value: '12 TRK', formatted: '20M OPT · 12 TRK', unit: '' },
          hdg: { label: 'True Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
        },
      }),
    },
    {
      id: 'ty_dass', name: 'Praetorian DASS Threat Fusion', bus: 'efa_atk', src: 'dass', dst: ['ac', 'mhdd'], periodMs: 220,
      build: () => ({
        lsRt: 8, lsSa: 18, hsWordCount: 32, hsFc: 0x02, hsDa: 0x01, hsSa: 0x08,
        hsWords: [0xDA55, 0x0001, 0x0000, 0x0030],
        summary: 'DASS ESM/MAW Active · Towed Decoy Stowed · 0 Lock',
        signals: { datalink: { label: 'DASS / MIDS', value: 'OK', formatted: 'DASS + LINK 16 OK', unit: '' } },
      }),
    },
    {
      id: 'ty_1760', name: 'ACS Meteor BVRAAM 1760E Poll', bus: 'b1760_sms', src: 'ac', dst: ['acs'], periodMs: 210,
      build: (pl) => ({
        xfer: 'BC_RT', station: 14, sa: 12, storeType: 'MBDA Meteor BVRAAM',
        headerWord: pl.masterArm ? 0xEF11 : 0xEF00,
        payloadWords: [pl.storesRemaining, packU16(pl.airspeedKt, 10), pl.masterArm ? 0x0001 : 0x0000],
        summary: `Meteor ×${pl.storesRemaining} Ramjet · ${pl.masterArm ? 'MASTER ARM' : 'SAFE'}`,
        signals: { stores: { label: 'ACS 1760E', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× Meteor (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
      }),
    },
    {
      id: 'ty_ucs_fuel', name: 'UCS Fuel Quantity & Altitude (A429)', bus: 'a429_ucs', src: 'ucs', dst: ['mhdd', 'fcc'], periodMs: 145,
      build: (pl) => ({
        labelOctal: 0o247, sdi: 0, bnrValue: Math.round(pl.fuelPct * 50), ssm: 3,
        summary: `UCS Fuel ${pl.fuelPct.toFixed(1)}% (${Math.round(pl.fuelPct * 50)} kg) · ALT ${Math.round(pl.altitudeFt)} ft`,
        signals: {
          fuel: { label: 'UCS Fuel (A429 L247)', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
          alt: { label: 'Altitude', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
        },
      }),
    },
  ],
  controls: makeStandardAirControls(),
  faults: [
    { id: 'cut_efabus_a', label: 'Cut EFAbus Optical Star A', cat: 'STANAG 3910', effect: 'Optical Star A dark — automatic failover to Dual Optical Star B.' },
    { id: 'cut_efabus_b', label: 'Cut EFAbus Optical Star B', cat: 'STANAG 3910', effect: 'Dual optical loss (with Star A cut) stops Captor/DASS bursts while FCS 1553B flies on.' },
    { id: 'cut_1553_a', label: 'Cut Quad FCS 1553B Bus A', cat: 'Layer 1', effect: 'FCS & EJ200 fail over immediately to redundant Bus B.' },
    { id: 'cut_1553_b', label: 'Cut Quad FCS 1553B Bus B', cat: 'Layer 1', effect: 'Dual 1553B loss drops EJ200 & FCS feeds to STALE.' },
    { id: 'stores_cut', label: 'ACS 1760E Stores Fault', cat: 'Layer 2', effect: 'Armament stores bus open; Meteor status goes STALE.' },
    { id: 'babbler', label: 'Inject Babbling RT', cat: 'Isolation', effect: 'Rogue node transmits out-of-slot until Bus Controller isolates it.' },
    { id: 'gen_fail', label: 'IDG Generator Failure', cat: 'Power', effect: 'Sheds Layer 2 Attack/Radar loads to protect Quad FCS until APU starts.' },
  ],
  scenarios: [
    {
      id: 'typhoon_3910_star',
      name: 'STANAG 3910 Dual-Speed Optical Burst & Star A→B Failover',
      summary: 'Inspect a hybrid 1 Mbps 1553B + 20 Mbps optical EFAbus transaction, then sever Optical Star A and verify seamless failover to Star B.',
      steps: [
        { title: 'Inspect Hybrid STANAG 3910 Frame', text: 'Click any orange EFAbus row in the Bus Log (or open Decoder) to see the 1 Mbps 1553B copper action word triggering the 20 Mbps 850nm optical burst with CRC-16 CCITT.', tab: 'log', action: (s) => s.repairAllFaults() },
        { title: 'Cut EFAbus Optical Star A', text: 'Optical Star A is severed — watch Wire & Power and the Bus Log: Captor radar and DASS instantaneously switch to Optical Star B ([B])!', tab: 'wire', action: (s) => s.toggleFault('cut_efabus_a', true) },
        { title: 'Sever Optical Star B (Dual Attack Bus Loss)', text: 'With both Attack optical couplers lost, Captor/DASS go STALE on the MHDD — yet Layer 1 Quad FCS 1553B and ARINC 429 Fuel keep flying completely isolated!', tab: 'display', action: (s) => s.toggleFault('cut_efabus_b', true) },
        { title: 'Restore Typhoon Buses', text: 'All EFAbus optical stars and FCS channels restored.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'typhoon_bus_tour',
      name: 'Typhoon Bus Architecture Tour',
      summary: 'Trace the separated flight-control, attack, stores and utility buses; inspect an RT-to-RT thrust transfer.',
      steps: [
        { title: 'Quad FCS / EJ200 Bus', text: 'Addresses, rates and message names are illustrative, built from public sources. The FCS commands the DECU on the redundant 1553B flight-control bus. Select the RT-to-RT thrust-demand transaction to inspect both terminal command words and responses.', evidence: 'Observe the FCS → EJ200 RT-to-RT transfer in the Wire & Timing scope.', tab: 'wire', focus: { buses: ['b1553_fcs'], nodes: ['fcc', 'ej200', 'ac'] }, camera: 'top', waitFor: (s) => s.log.some(f => f.msgId === 'ty_fcs_rt_rt'), waitText: 'Waiting for the next FCS → EJ200 RT-to-RT transfer…', select: { msgId: 'ty_fcs_rt_rt' }, scope: true, expect: (s) => s.selectedFrame?.decoded?.xfer === 'RT_RT' },
        { title: 'EFAbus Attack Star', text: 'Captor/PIRATE and Praetorian DASS share the dual-speed STANAG 3910 attack network: 1 Mbps low-speed control followed by optical bursts for sensor data.', evidence: 'Look for the radar and DASS nodes on the attack bus; the optical payload is not the flight-control bus.', tab: 'wire', focus: { buses: ['efa_atk'], nodes: ['ac', 'captor', 'dass', 'mhdd'] }, camera: 'iso' },
        { title: 'MIL-STD-1760 Stores Interface', text: 'The Armament Control System polls the stores interface separately from flight control and the sensor network.', evidence: 'The bus connects the Attack Computer to the stores controller; it is not part of the EFAbus optical star.', tab: 'wire', focus: { buses: ['b1760_sms'], nodes: ['ac', 'acs'] }, camera: 'side' },
        { title: 'ARINC 429 Utilities', text: 'Fuel and utility words take a separate one-way ARINC 429 path into the flight displays and control computers.', evidence: 'This bus remains distinct from the redundant command/response networks.', tab: 'wire', focus: { buses: ['a429_ucs'], nodes: ['ucs', 'fcc', 'mhdd'] }, camera: 'iso' },
      ],
    },
    {
      id: 'typhoon_bus_load',
      name: 'Typhoon Bus Load & Frame Overrun',
      summary: 'Compare queued maintenance traffic placed in spare time with an immediate burst that exceeds a 12.5 ms minor frame.',
      steps: [
        { title: 'Maintenance Dump in Spare Time', text: 'Queue eight aperiodic 32-word transfers with the spare-time policy. The scheduler places them only where the minor-frame table has room.', evidence: 'Check the bus load peak; the spare-time batch completes without overrunning a 12.5 ms frame.', tab: 'wire', focus: { buses: ['b1553_fcs'], nodes: ['fcc', 'ej200'] }, camera: 'top', action: (s) => { markDump(s, 'b1553_fcs'); s.queueAperiodic('b1553_fcs', 'ty_maint_dump', { policy: 'spare', count: 8 }); }, waitFor: (s) => dumpDrained(s, 'b1553_fcs', 'ty_maint_dump'), waitText: 'Waiting for the spare-time dump to drain…', select: { busId: 'b1553_fcs', msgId: 'ty_maint_dump' }, scope: true, expect: (s) => s.getBusTiming('b1553_fcs').overruns === 0 && dumpPeakRose(s, 'b1553_fcs') },
        { title: 'Immediate Burst Overruns the Frame', text: 'The same dump is now sent as an immediate burst. The scheduler preserves the traffic and carries the next minor-frame start late instead of silently dropping the backlog.', evidence: 'Wait for the overrun marker, then inspect the late frame on the selected bus timeline.', tab: 'wire', action: (s) => s.queueAperiodic('b1553_fcs', 'ty_maint_dump', { policy: 'immediate', count: 24 }), waitFor: (s) => s.getBusTiming('b1553_fcs').overruns > 0, waitText: 'Waiting for the immediate burst to exceed the minor-frame budget…', select: { busId: 'b1553_fcs', msgId: 'ty_maint_dump' }, scope: true, expect: (s) => s.getBusTiming('b1553_fcs').overruns > 0 && s.selectedFrame?.msgId === 'ty_maint_dump' },
      ],
    },
    {
      id: 'typhoon_bc_takeover',
      name: 'Typhoon Bus Controller Takeover',
      summary: 'Follow primary-BC loss, the silent interval, and the backup controller resuming the FCS bus schedule.',
      steps: [
        { title: 'Primary FCS BC Fails', text: 'The primary FCS controller stops issuing commands. The simulation pauses during the silent interval so the WARNING can be inspected before takeover.', evidence: 'The caution/warning panel marks the silent BC condition as a WARNING.', tab: 'display', focus: { buses: ['b1553_fcs'], nodes: ['fcc', 'ac', 'ej200'] }, action: (s, app) => { s.toggleFault('bc_fail:b1553_fcs', true); app.setPaused(true); }, expect: (s) => computeWarnings(s).some(w => w.level === 'WARNING' && w.text === `${s.busState.get('b1553_fcs').name} BC SILENT`) },
        { title: 'Silent Minor Frames on the Timeline', text: 'Still paused, the simulation steps one 12.5 ms minor frame at a time. With no BC issuing commands, no RT may talk, so the FCS bus carries nothing at all.', evidence: 'On the Wire tab, the FCS bus frame timeline reads "frame #N idle": the minor frame since BC FAILED carried no transactions, and the newest frame on this bus (selected in the scope) predates the failure.', tab: 'wire', action: (s, app) => { app.setPaused(true); showSilentFrame(s, 'b1553_fcs'); }, waitFor: (s) => silentFrameShown(s, 'b1553_fcs') || !s.busState.get('b1553_fcs').bcFail || s.busState.get('b1553_fcs').bcFail.tookOver, waitText: 'Waiting for a missed minor frame to close…', select: { busId: 'b1553_fcs' }, scope: true, expect: (s) => silentFrameShown(s, 'b1553_fcs') && s.selectedFrame?.busId === 'b1553_fcs' && s.selectedFrame.ts <= s.busState.get('b1553_fcs').bcFail.atSec },
        { title: 'Backup Attack Computer Takes Control', text: 'Resume the simulation. After three missed 12.5 ms minor frames, the Attack Computer becomes backup BC and the FCS schedule resumes.', evidence: 'The BC SILENT warning clears and the panel now shows a BACKUP BC CAUTION.', tab: 'display', action: (s, app) => app.setPaused(false), waitFor: (s) => s.busState.get('b1553_fcs').bcFail?.tookOver === true, waitText: 'Waiting for the backup BC to take control…', expect: (s) => s.busState.get('b1553_fcs').activeBc === 'ac' && computeWarnings(s).some(w => w.level === 'CAUTION' && w.text === `${s.busState.get('b1553_fcs').name} BACKUP BC`) },
        { title: 'Inspect the Takeover Log', text: 'The controller handoff is also recorded as a system event in the Bus Log.', evidence: 'Find the BACKUP BC line showing the Attack Computer took control.', tab: 'log', expect: (s) => s.log.some(f => f.tag === 'BACKUP BC' && /Attack Comp/.test(f.summary)) },
        { title: 'Restore Primary Control', text: 'Clear the injected BC failure and return the bus to its baseline controller.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'typhoon_no_response',
      name: 'Typhoon Unresponsive EJ200 Terminal',
      summary: 'Follow a no-response timeout, redundant-channel retry, and stale engine telemetry.',
      steps: [
        { title: 'EJ200 Stops Answering', text: 'Inject a no-response condition on the EJ200 RT. The scope shows the 14 µs status timeout, then the controller retries the telemetry poll on Bus B.', evidence: 'Select the retry frame: confirm the no-response gap is 14 µs and the retry channel is B.', tab: 'wire', focus: { buses: ['b1553_fcs'], nodes: ['ej200', 'fcc'] }, action: (s) => s.toggleFault('no_resp:ej200', true), waitFor: (s) => s.log.some(f => f.msgId === 'ty_ej200' && f.isRetry && f.busChannel === 'B'), waitText: 'Waiting for the RT timeout and Bus B retry…', select: { msgId: 'ty_ej200' }, scope: true, expect: (s) => s.selectedFrame?.isRetry && s.selectedFrame.busChannel === 'B' && s.selectedFrame.decoded.gaps.some(g => g.us === 14) },
        { title: 'Engine Data Ages to STALE', text: 'Repeated polls still receive no RT response. The last valid RPM/thrust value remains visible with an increasing age, then crosses its freshness limit. The FCS canard command is also addressed to the EJ200 terminal (RT 4), so it times out too: the FCS attitude value goes STALE and the panel raises a WARNING.', evidence: 'The engine signal is STALE and its age exceeds the message freshness threshold; the FCS attitude WARNING on the panel comes from the same silent RT.', tab: 'display', waitFor: (s) => s.getSignal('rpm').status === 'STALE', waitText: 'Waiting for the last valid EJ200 value to age…', expect: (s) => s.getSignal('rpm').status === 'STALE' && s.getSignal('rpm').ageMs >= 600 },
        { title: 'Restore EJ200 Telemetry', text: 'Clear the RT fault and wait for a fresh engine poll to replace the stale value.', tab: 'controls', action: (s) => s.repairAllFaults(), waitFor: (s) => s.getSignal('rpm').status === 'OK', waitText: 'Waiting for a fresh RT response…', expect: (s) => s.getSignal('rpm').status === 'OK' },
      ],
    },
  ],
});

// ── 11. F-35 LIGHTNING II ────────────────────────────────────────────────────
registerVehiclePack({
  id: 'f35',
  name: 'F-35 Lightning II',
  shortName: 'F-35',
  domain: 'air',
  category: '5th-Gen Stealth Multi-Role',
  modelType: 'f35',
  cruiseKt: 540,
  defaultStores: 4,
  architecture: 'Triplex SAE AS5643 (IEEE 1394b 400M Self-Healing VSN) · Dual-Switch 2GFC ICP Mission Fabric · 270V DC EHAs · 1760E Bays',
  datalinks: ['MADL Stealth Datalink', 'Link 16', 'CNI Multi-Function RF', 'SATCOM'],
  power: { standard: 'MIL-STD-704F (270V DC)', railLabel: '270V DC Power-by-Wire + PTMS (Fuel Heat Sink)', unit: 'kW', capacity: 80, baseLoad: 26, radarDraw: 18 },
  variants: [
    {
      id: 'f35a', name: 'F-35A (CTOL)', role: 'Conventional Take-Off & Landing · 9g · Internal 25mm Gun',
      deltaNote: 'Triplex VMC AS5643 self-healing loop, 2GFC dual-switch ICP sensor fusion (APG-81 + EOTS + 6× DAS + ASQ-239), 270V DC EHAs, internal 1760E bays.',
    },
    {
      id: 'f35b', name: 'F-35B (STOVL)', role: 'Short Take-Off / Vertical Landing · Rolls-Royce LiftSystem',
      deltaNote: 'Hot-adds Rolls-Royce LiftFan, Clutch, Roll Posts & 3-Bearing Swivel Module (3BSM) nodes on VSN AS5643 Bus 3!',
      powerOverride: { capacity: 88, baseLoad: 32, radarDraw: 18 },
      addNodes: [
        { id: 'liftsys', name: 'LiftSystem (LiftFan + 3BSM + Roll Posts)', short: 'LiftSystem', layer: 1, primaryBus: 'vsn_a', pos: [0.95, 0.25, 0.0], powerDraw: 10, prov: 'pub', role: 'Shaft-driven LiftFan, clutch, wing roll posts, and 95° 3-bearing swivel nozzle commanded over AS5643.' },
      ],
      addMessages: [
        {
          id: 'f35b_stovl', name: 'STOVL LiftFan & 3BSM Swivel', bus: 'vsn_a', src: 'vmc', dst: ['liftsys', 'f135'], periodMs: 110,
          gatewayForward: { viaNode: 'icp', toBus: 'fc_icp', toDst: ['pcd'] },
          build: (pl) => ({
            channel: 18, msgId: 0x570B,
            payloadQuads: [pl.stovlMode ? 0x0001005F : 0x00000000, packU16(pl.engineRpm, 10)],
            summary: pl.stovlMode ? 'STOVL ACTIVE · LiftFan Clutch ENGAGED · 3BSM 95° · Roll Posts OPEN' : 'CTOL Cruise · LiftFan Doors CLOSED · 3BSM 0°',
            signals: { stovl: { label: 'F-35B LiftSystem', value: pl.stovlMode ? 95 : 0, formatted: pl.stovlMode ? 'STOVL 95° CLUTCH IN' : 'CTOL 0° STOWED', unit: '' } },
          }),
        },
      ],
    },
    {
      id: 'f35c', name: 'F-35C (Carrier CV)', role: 'Carrier Variant · Folding Wing (13.1m) · Tailhook',
      deltaNote: 'Larger 62.1 m² folding wing, reinforced carrier landing gear & tailhook telemetry on VSN Bus 2.',
    },
  ],
  nodes: [
    { id: 'vmc', name: 'Triplex Vehicle Mgmt Comp (VMC A/B/C)', short: 'Triplex VMC', layer: 1, isController: true, primaryBus: 'vsn_a', pos: [2.2, -0.2, 0.0], powerDraw: 8, prov: 'pub', role: 'Triple-redundant flight control & utilities computers generating 12.5 ms AS5643 STOF frames & voting over CCDL.' },
    { id: 'incp', name: 'Cockpit Inceptors & Fwd FCS Sensors', short: 'Inceptors', layer: 1, primaryBus: 'vsn_a', pos: [3.4, 0.15, 0.25], powerDraw: 3, prov: 'pub', role: 'Side-stick, throttle, pedals & air-data sensors transmitting at pre-allocated AS5643 offsets.' },
    { id: 'eha', name: '270V DC Electrohydrostatic Actuators', short: '270V EHAs', layer: 1, primaryBus: 'vsn_a', pos: [-2.4, -0.05, 2.3], powerDraw: 11, prov: 'pub', role: 'Power-by-wire flaperon & tail actuators performing mid-value select across VMC A/B/C.' },
    { id: 'f135', name: 'F135-PW-100/600 FADEC + PTMS', short: 'F135 / PTMS', layer: 1, primaryBus: 'vsn_a', pos: [-3.5, 0.0, 0.0], powerDraw: 7, prov: 'pub', role: '40,000 lbf turbofan FADEC + Power & Thermal Management System (fuel heat sink).' },
    { id: 'icp', name: 'Integrated Core Processor (Dual 2GFC)', short: 'ICP 2GFC', layer: 3, isController: true, primaryBus: 'fc_icp', pos: [1.3, 0.1, -0.35], powerDraw: 14, prov: 'pub', role: 'Dual-switch Fibre Channel mission supercomputer fusing APG-81, EOTS, 6× DAS & ASQ-239.' },
    { id: 'apg81', name: 'AN/APG-81 AESA + EOTS + 6× DAS', short: 'APG-81/DAS', layer: 3, primaryBus: 'fc_icp', pos: [4.8, -0.1, 0.0], powerDraw: 16, prov: 'pub', role: 'LPI AESA radar, chin EOTS targeting, and 360° spherical DAS IR cameras over 2GFC.' },
    { id: 'pcd', name: '20×8" PCD + Gen III HMDS Helmet', short: 'PCD / HMDS', layer: 3, primaryBus: 'fc_icp', pos: [3.3, 0.52, -0.1], powerDraw: 7, prov: 'pub', role: 'Panoramic Cockpit Display & 40°×30° biocular helmet display fed strictly by ICP/VSN packets.' },
    { id: 'bays', name: 'Internal Weapons Bays (MIL-STD-1760E)', short: 'Bay 1760E', layer: 2, primaryBus: 'b1760_bay', pos: [-0.2, -0.55, 0.0], rt: 10, powerDraw: 5, prov: 'mod', role: 'Dual internal stealth weapons bays on MIL-STD-1553B / MIL-STD-1760E.' },
  ],
  buses: [
    { id: 'vsn_a', name: 'VSN Triplex SAE AS5643 (1394b)', protocol: 'AS5643', layer: 1, redundant: true, nodes: ['vmc', 'incp', 'eha', 'f135', 'icp'] },
    { id: 'fc_icp', name: 'Mission Systems 2GFC Fibre Channel', protocol: 'FC', layer: 3, redundant: true, nodes: ['icp', 'apg81', 'pcd', 'bays'] },
    { id: 'b1760_bay', name: 'Internal Bay MIL-STD-1760E', protocol: '1760E', layer: 2, redundant: true, nodes: ['icp', 'bays'] },
  ],
  messages: [
    {
      id: 'f35_stof', name: 'VSN 12.5ms STOF & EHA Mid-Value Cmd', bus: 'vsn_a', src: 'vmc', dst: ['eha', 'incp', 'icp'], periodMs: 90,
      gatewayForward: { viaNode: 'icp', toBus: 'fc_icp', toDst: ['pcd'] },
      build: (pl, sim) => ({
        channel: 31, msgId: 0x5354, isStof: true,
        payloadQuads: [sim.frameSeq >>> 0, (packU16(pl.pitch, 10, 90) << 16) | packU16(pl.roll, 10, 90)],
        summary: `STOF 12.5ms Frame · 3-VMC Vote OK · EHA P ${pl.pitch}° R ${pl.roll}°`,
        signals: {
          attitude: { label: 'VMC Triplex Vote', value: pl.pitch, formatted: `3/3 VOTE (P ${pl.pitch}° R ${pl.roll}°)`, unit: '' },
          alt: { label: 'Baro-Inertial Alt', value: pl.altitudeFt, formatted: `${Math.round(pl.altitudeFt)} ft`, unit: 'ft' },
          speed: { label: 'Airspeed (IAS)', value: pl.airspeedKt, formatted: `${Math.round(pl.airspeedKt)} kt`, unit: 'kt' },
        },
      }),
    },
    {
      id: 'f35_f135', name: 'F135 FADEC & PTMS Fuel Sink', bus: 'vsn_a', src: 'f135', dst: ['vmc', 'icp'], periodMs: 120,
      build: (pl) => ({
        channel: 12, msgId: 0x0F35,
        payloadQuads: [packU16(pl.engineRpm, 10), packU16(pl.fuelPct, 100)],
        summary: `F135 N2 ${pl.engineRpm.toFixed(0)}% · PTMS Thermal OK · Fuel ${pl.fuelPct.toFixed(1)}%`,
        signals: {
          rpm: { label: 'F135-PW Thrust', value: pl.engineRpm, formatted: `${pl.engineRpm.toFixed(0)}%`, unit: '%' },
          torque: { label: '270V PTMS Load', value: pl.throttle, formatted: `${pl.throttle}%`, unit: '%' },
          fuel: { label: 'Fuel / Heat Sink', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
        },
      }),
    },
    {
      id: 'f35_apg81', name: 'APG-81 / EOTS / DAS Fusion Track', bus: 'fc_icp', src: 'apg81', dst: ['icp', 'pcd'], periodMs: 135, requiresRadar: true,
      build: (pl) => ({
        dId: 0x010200, sId: 0x010400, streamName: 'ICP.SensorFusion',
        summary: `2GFC Sensor Fusion · APG-81 LPI + 6× DAS Spherical · HDG ${Math.round(pl.headingDeg)}°`,
        signals: {
          flir: { label: 'APG-81 / DAS 2GFC', value: 'FUSED', formatted: '2GFC FUSION LOCK', unit: '' },
          hdg: { label: 'HMDS Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          datalink: { label: 'MADL / Link 16', value: 'LPI', formatted: 'MADL STEALTH SYNC', unit: '' },
        },
      }),
    },
    {
      id: 'f35_bays', name: 'Internal Bay Stores 1760E', bus: 'b1760_bay', src: 'icp', dst: ['bays'], periodMs: 225,
      build: (pl) => ({
        station: 10, sa: 12, storeType: 'Internal Bay Store',
        headerWord: pl.masterArm ? 0x35FF : 0x3500,
        payloadWords: [pl.storesRemaining, packU16(pl.altitudeFt, 1)],
        summary: `Bay Doors Closed · ${pl.storesRemaining}× Stores · ${pl.masterArm ? 'CONSENT ARMED' : 'SAFE'}`,
        signals: { stores: { label: 'Internal Bay 1760', value: pl.storesRemaining, formatted: `${pl.storesRemaining}× Bay (${pl.masterArm ? 'ARM' : 'SAFE'})`, unit: '' } },
      }),
    },
  ],
  controls: [
    ...makeStandardAirControls(),
    { key: 'stovlMode', label: 'F-35B STOVL Conversion', type: 'toggle' },
  ],
  faults: [
    { id: 'as5643_cut1', label: 'Cut AS5643 Loop (Break #1)', cat: '1394b Loop', effect: '180µs bus reset — standby loop link enables automatically (SELF-HEALED!).' },
    { id: 'as5643_cut2', label: 'Cut AS5643 Loop (Break #2)', cat: '1394b Loop', effect: 'Second cable cut splits the loop — VSN telemetry drops to STALE.' },
    { id: 'fc_sw_a', label: 'Fail ICP FC Switch A', cat: '2GFC Fabric', effect: 'Dual-switch Fibre Channel seamlessly fails over to Switch B.' },
    { id: 'fc_sw_b', label: 'Fail ICP FC Switch B', cat: '2GFC Fabric', effect: 'Both ICP FC switches offline — APG-81/DAS & PCD fusion drop while VSN flies on.' },
    { id: 'stores_cut', label: 'Internal Bay 1760E Fault', cat: 'Layer 2', effect: 'Weapons bay bus open; stores status goes STALE.' },
    { id: 'babbler', label: 'Babbling RIO on AS5643', cat: '1394b PHY', effect: 'VMC issues IEEE 1394b PHY port-disable remote commands to isolate the babbler.' },
    { id: 'gen_fail', label: '270V Generator Failure', cat: 'Power', effect: '270V DC load-sheds non-essential mission loads until PTMS emergency power engages.' },
  ],
  scenarios: [
    {
      id: 'f35_loop_heal',
      name: 'AS5643 Loop Self-Healing (1st Break Heals, 2nd Splits) & VPC',
      summary: 'Experience F-35 IEEE 1394b loop self-healing and inspect the Vertical Parity Check (VPC) + Header/Data CRC-32 quadlets.',
      steps: [
        { title: 'Inspect AS5643 STOF Packet & VPC', text: 'Look at the Decoder tab showing a live cyan AS5643 STOF frame: tcode 0xA header, Header CRC-32, Vertical Parity Check (VPC), and Data CRC-32 — click Flip 1 Wire Bit to see VPC catch corruption!', tab: 'decoder', action: (s) => { s.repairAllFaults(); const f = s.log.find(x => x.protocol === 'AS5643'); if (f) s.selectedFrame = f; } },
        { title: 'Inject 1st Cable Cut on AS5643 Loop', text: 'First cable break! IEEE 1394b performs a ~180 µs bus reset and enables the standby loop link — look at Wire & Power: LOOP HEALED (STBY ACTIVE) with zero stale gauges!', tab: 'wire', action: (s) => s.toggleFault('as5643_cut1', true) },
        { title: 'Inject 2nd Cable Cut (Loop Split)', text: 'A second break splits the ring. VSN frames stop arriving and Display immediately marks VMC Attitude, Airspeed & F135 STALE — while ICP 2GFC stays alive.', tab: 'display', action: (s) => s.toggleFault('as5643_cut2', true) },
        { title: 'Repair AS5643 Loop', text: 'Standby link closes and full triplex VSN resumes.', tab: 'controls', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'f35b_stovl_conv',
      name: 'F-35B STOVL LiftSystem Conversion over VSN Bus 3',
      summary: 'Hot-swap to F-35B and engage STOVL conversion: PCD → ICP → VMC → LiftFan clutch, 3BSM 95° swivel & wing roll posts.',
      steps: [
        { title: 'Hot-Swap to F-35B STOVL Variant', text: 'Notice the Rolls-Royce LiftSystem node dynamically joins the 3D fuselage harness on AS5643 Bus 3!', tab: 'controls', action: (s, app) => app.selectVariant('f35b') },
        { title: 'Engage STOVL Mode', text: 'STOVL conversion commanded — watch AS5643 packets command LiftFan clutch engagement and 3BSM 95° nozzle swivel while airspeed drops to hover!', tab: 'log', action: (s) => s.setControl('stovlMode', true) },
        { title: 'Return to CTOL Cruise', text: 'LiftFan doors close and 3BSM returns to 0°.', tab: 'display', action: (s) => s.setControl('stovlMode', false) },
      ],
    },
  ],
});

// ── 12. FORD RANGER WILDTRAK (PX2/PX3) ───────────────────────────────────────
registerVehiclePack({
  id: 'ranger',
  name: 'Ford Ranger Wildtrak (PX2/PX3)',
  shortName: 'Ford Ranger',
  domain: 'civil',
  category: '4×4 Double-Cab Pickup (ISO 11898)',
  modelType: 'ranger',
  maxKph: 175,
  defaultStores: 0,
  architecture: 'ISO 11898 11-bit Multi-Bus CAN (HS-CAN1 500k · HS-CAN2 ADAS · HS-CAN3 Cluster · MS-CAN 125k) + GWM Gateway',
  datalinks: ['OBD-II DLC (Pins 6/14 & 3/11)', 'ISO-TP / UDS Diagnostics', 'TPMS 433 MHz RF', 'PATS Keyless Fob'],
  power: { standard: 'ISO 16750 (12V)', railLabel: '12V Automotive (14.4V · 210A Smart Alternator)', unit: 'A', capacity: 210, baseLoad: 48, radarDraw: 14 },
  variants: [
    {
      id: 'px3_wildtrak', name: 'PX3 Wildtrak 2.0 Bi-Turbo (10R80)', role: '2019–2022 4×4 Double-Cab',
      deltaNote: '4 CAN trunks (HS-CAN1 Powertrain, HS-CAN2 ADAS IPMA/CCM, HS-CAN3 IPC/SYNC3, MS-CAN Body) bridged strictly by the GWM Gateway.',
    },
    {
      id: 'px2_32', name: 'PX2 Wildtrak 3.2L TDCi (6R80)', role: '2016–2018 5-Cyl Diesel 4×4',
      deltaNote: 'Classic 3.2L 5-cylinder TDCi + 6R80 6-speed auto sharing the same 4-bus HS/MS-CAN architecture.',
    },
    {
      id: 'nextgen_2022', name: 'Next-Gen Ranger (2022+ CAN-FD)', role: 'Next-Gen 2 Mbps CAN-FD + SYNC 4A',
      deltaNote: 'Upgrades HS-CAN trunks to 2 Mbps CAN-FD with expanded ADAS/360° camera bandwidth and 12" SYNC 4A.',
      powerOverride: { capacity: 250, baseLoad: 64, radarDraw: 22 },
    },
  ],
  nodes: [
    { id: 'pcm', name: 'PCM (Powertrain Control Module)', short: 'PCM', layer: 1, isController: true, primaryBus: 'hscan1', pos: [1.75, 0.28, 0.35], powerDraw: 14, prov: 'mod', role: 'Engine fueling, turbo boost, in-tank fuel sender (0x120) & RPM/torque (0x201) on HS-CAN1.' },
    { id: 'tcm', name: 'TCM (10R80 / 6R80 Valve Body)', short: 'TCM', layer: 1, primaryBus: 'hscan1', pos: [0.65, -0.22, 0.0], powerDraw: 8, prov: 'mod', role: 'Transmission gear selection, torque converter lockup & shift scheduling.' },
    { id: 'abs', name: 'ABS / ESC Stability Module', short: 'ABS / ESC', layer: 1, primaryBus: 'hscan1', pos: [1.5, 0.05, -0.55], powerDraw: 12, prov: 'mod', role: '4× wheel-speed sensors, vehicle speed (0x215), traction control & hill descent.' },
    { id: 'gwm', name: 'GWM (Gateway Module + DLC)', short: 'GWM / DLC', layer: 1, isController: true, primaryBus: 'hscan1', pos: [0.65, 0.35, -0.45], powerDraw: 6, prov: 'pub', role: 'Central router forwarding selected HS-CAN1/2 & MS-CAN frames onto HS-CAN3 for the cluster & OBD-II DLC.' },
    { id: 'adas', name: 'IPMA Camera + CCM ACC Radar', short: 'IPMA / CCM', layer: 2, primaryBus: 'hscan2', pos: [2.25, 0.12, 0.0], powerDraw: 14, prov: 'pub', role: 'Windshield lane-keeping camera & bumper 77 GHz adaptive cruise radar on HS-CAN2.' },
    { id: 'ipc', name: 'IPC (Instrument Cluster) + SYNC 3', short: 'IPC / SYNC3', layer: 3, primaryBus: 'hscan3', pos: [0.65, 0.72, 0.38], powerDraw: 15, prov: 'pub', role: 'Draws gauges strictly from HS-CAN3 gateway-forwarded frames (logs U-codes if GWM/PCM goes silent).' },
    { id: 'bcm', name: 'BCM + HVAC + PAM (MS-CAN 125k)', short: 'BCM / MS-CAN', layer: 2, primaryBus: 'mscan', pos: [-0.45, 0.25, 0.5], powerDraw: 18, prov: 'pub', role: 'Lamps, central locking, PATS keyless start, climate control, and rear park-aid sensors.' },
  ],
  buses: [
    { id: 'hscan1', name: 'HS-CAN1 Powertrain (500k)', protocol: 'CAN11', layer: 1, redundant: false, bitrate: 500_000, nodes: ['pcm', 'tcm', 'abs', 'gwm'] },
    { id: 'hscan2', name: 'HS-CAN2 ADAS / Radar (500k)', protocol: 'CAN11', layer: 2, redundant: false, bitrate: 500_000, nodes: ['gwm', 'adas'] },
    { id: 'hscan3', name: 'HS-CAN3 Cluster / SYNC3 (500k)', protocol: 'CAN11', layer: 3, redundant: false, bitrate: 500_000, nodes: ['gwm', 'ipc'] },
    { id: 'mscan', name: 'MS-CAN Body / HVAC (125k)', protocol: 'CAN11', layer: 2, redundant: false, bitrate: 125_000, nodes: ['gwm', 'bcm'] },
  ],
  messages: [
    {
      id: 'rg_pcm_rpm', name: 'PCM Engine RPM & Fuel (0x120)', bus: 'hscan1', src: 'pcm', dst: ['gwm', 'tcm'], periodMs: 95,
      gatewayOnlySignals: true, // IPC ONLY receives this after GWM forwards to HS-CAN3!
      gatewayForward: { viaNode: 'gwm', toBus: 'hscan3', toDst: ['ipc'] },
      build: (pl) => {
        const rpmRaw = clamp(Math.round(pl.engineRpm * 4), 0, 0xFFFF);
        const fuelByte = clamp(Math.round(pl.fuelPct * 2.55), 0, 255);
        return {
          id11: 0x120,
          dataBytes: [(rpmRaw >> 8) & 0xFF, rpmRaw & 0xFF, fuelByte, clamp(Math.round(pl.torquePct), 0, 100), pl.fourWd ? 0x04 : 0x02, 0x10, 0x00, 0x5A],
          summary: `RPM ${Math.round(pl.engineRpm)} · Fuel ${pl.fuelPct.toFixed(1)}% · ${pl.fourWd ? '4H LOCK' : '2H'}`,
          signals: {
            rpm: { label: 'Engine RPM (0x120→IPC)', value: pl.engineRpm, formatted: `${Math.round(pl.engineRpm)} RPM`, unit: 'RPM' },
            fuel: { label: 'Damped Fuel (0x120→IPC)', value: pl.fuelPct, formatted: `${pl.fuelPct.toFixed(1)}%`, unit: '%' },
            turret: { label: 'Steering Angle', value: pl.steer, formatted: `STR ${pl.steer >= 0 ? '+' : ''}${pl.steer}°`, unit: '' },
          },
        };
      },
    },
    {
      id: 'rg_abs_spd', name: 'ABS Wheel Speed & ESC (0x215)', bus: 'hscan1', src: 'abs', dst: ['gwm', 'pcm'], periodMs: 110,
      gatewayOnlySignals: true,
      gatewayForward: { viaNode: 'gwm', toBus: 'hscan3', toDst: ['ipc'] },
      build: (pl) => {
        const spdRaw = clamp(Math.round(pl.speedKph * 100), 0, 0xFFFF);
        return {
          id11: 0x215,
          dataBytes: [(spdRaw >> 8) & 0xFF, spdRaw & 0xFF, clamp(Math.round(pl.steer + 90), 0, 180), 0x01, 0x00, 0x00, 0x00, 0xA3],
          summary: `Speed ${Math.round(pl.speedKph)} km/h · ESC Nominal · Steer ${pl.steer}°`,
          signals: {
            speed: { label: 'Vehicle Speed (0x215)', value: pl.speedKph, formatted: `${Math.round(pl.speedKph)} km/h`, unit: 'km/h' },
            hdg: { label: 'Compass Heading', value: pl.headingDeg, formatted: `${String(Math.round(pl.headingDeg)).padStart(3, '0')}°`, unit: '°' },
          },
        };
      },
    },
    {
      id: 'rg_adas', name: 'CCM ACC Radar & Lane Keep (0x3A2)', bus: 'hscan2', src: 'adas', dst: ['gwm'], periodMs: 145, requiresRadar: true,
      gatewayForward: { viaNode: 'gwm', toBus: 'hscan3', toDst: ['ipc'] },
      build: (pl) => ({
        id11: 0x3A2,
        dataBytes: [pl.accOn ? 0x03 : 0x00, 0x28, 0x00, 0x45, 0x01, 0x00, 0x00, 0x11],
        summary: pl.accOn ? 'ACC Locked · Lead 40m · Lane Centered' : 'ACC Standby',
        signals: { flir: { label: 'IPMA / CCM ADAS', value: pl.accOn ? 'ACC' : 'STBY', formatted: pl.accOn ? 'ACC 40m + LKA' : 'STANDBY', unit: '' } },
      }),
    },
    {
      id: 'rg_bcm', name: 'BCM Lamps / Doors / Park Aid (0x410)', bus: 'mscan', src: 'bcm', dst: ['gwm'], periodMs: 220,
      build: (pl) => ({
        id11: 0x410,
        dataBytes: [0x1C, 0x00, 0x64, 0x22, pl.fourWd ? 0x04 : 0x02, 0x00, 0x00, 0x09],
        summary: `MS-CAN 125k · Doors Locked · 4×4=${pl.fourWd ? '4H' : '2H'} · TPMS 34 psi`,
        signals: { datalink: { label: 'BCM / MS-CAN 125k', value: 'OK', formatted: `${pl.fourWd ? '4H' : '2H'} · 34 PSI`, unit: '' } },
      }),
    },
  ],
  controls: [
    { key: 'throttle', label: 'Accelerator Pedal', type: 'range', min: 0, max: 100, step: 1, unit: '%' },
    { key: 'steer', label: 'EPAS Steering Wheel', type: 'range', min: -35, max: 35, step: 1, unit: '°' },
    { key: 'fourWd', label: '4×4 Selector (4H / e-Locker)', type: 'toggle' },
    { key: 'accOn', label: 'Adaptive Cruise (CCM Radar)', type: 'toggle' },
    { key: 'radarOn', label: 'IPMA Camera + CCM Active', type: 'toggle' },
    { key: 'running', label: 'Ignition / Engine Running', type: 'toggle' },
  ],
  faults: [
    { id: 'gwm_fail', label: 'Gateway Module (GWM) Fail', cat: 'Gateway', effect: 'Stops forwarding HS-CAN1→HS-CAN3: PCM keeps running, but IPC Cluster goes STALE (U0100)!' },
    { id: 'can_short', label: 'Short HS-CAN1 CAN-H to GND', cat: 'ISO 11898', effect: 'Drives HS-CAN1 TEC +16/frame → ERROR-PASSIVE → BUS-OFF (256).' },
    { id: 'can_term', label: 'Remove 120Ω Terminator', cat: 'ISO 11898', effect: 'Bus impedance jumps 60Ω→120Ω causing waveform ringing & CRC-15 errors.' },
    { id: 'babbler', label: 'Inject Babbling ECU', cat: 'Arbitration', effect: 'High-priority 0x001 babbler floods bus until isolated.' },
    { id: 'gen_fail', label: '12V Alternator Drop', cat: 'Power', effect: 'BMS sheds comfort/ADAS loads to protect powertrain CAN.' },
  ],
  scenarios: [
    {
      id: 'ranger_gwm_gateway',
      name: 'GWM Gateway Forwarding (PCM → HS-CAN1 → GWM → HS-CAN3 → IPC)',
      summary: 'See why the Ford Ranger Instrument Cluster depends on the Gateway Module: kill the GWM and watch the cluster go STALE even while HS-CAN1 is healthy!',
      steps: [
        { title: 'Trace Gateway-Forwarded Frames', text: 'Look at the Bus Log: PCM sends 0x120 (RPM & Fuel) on HS-CAN1, then GWM immediately forwards a copy (GWM←hscan1) onto HS-CAN3 for the IPC Instrument Cluster!', tab: 'log', action: (s) => s.repairAllFaults() },
        { title: 'Inspect 11-bit CAN Frame & Stuff Bits', text: 'Open the Decoder tab to inspect the exact 11-bit ISO 11898 frame, CRC-15 (0x4599), and yellow stuff bits inserted after every 5 identical bits.', tab: 'decoder', action: () => {} },
        { title: 'Fail the Gateway Module (GWM)', text: 'GWM is now offline! Notice HS-CAN1 packets still flow between PCM, TCM & ABS — yet on the Display tab, RPM, Speed & Fuel turn STALE because IPC on HS-CAN3 receives nothing!', tab: 'display', action: (s) => s.toggleFault('gwm_fail', true) },
        { title: 'Restore GWM Gateway', text: 'GWM recovers and immediately resumes bridging HS-CAN1 → HS-CAN3.', tab: 'wire', action: (s) => s.repairAllFaults() },
      ],
    },
    {
      id: 'ranger_can_short',
      name: 'HS-CAN1 CAN-H Short → TEC Climb → Bus-Off',
      summary: 'Short HS-CAN1 CAN-H to ground, watch the oscilloscope collapse to 0V, and watch ISO 11898 TEC climb to Bus-Off (256).',
      steps: [
        { title: 'Short HS-CAN1 CAN-H to 0V', text: 'Watch Wire & Power: CAN-H drops to 0V on the scope, TEC climbs +16 per frame → ERROR-PASSIVE → BUS-OFF, while MS-CAN 125k stays unaffected!', tab: 'wire', action: (s) => { s.repairAllFaults(); s.toggleFault('can_short', true); } },
        { title: 'Repair Short & Clear U-Codes', text: 'CAN-H short repaired — TEC resets to 0 and all 4 CAN buses return nominal.', tab: 'display', action: (s) => s.repairAllFaults() },
      ],
    },
  ],
});
