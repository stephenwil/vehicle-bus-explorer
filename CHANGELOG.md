# Changelog

## v2.3.0 — 2026-12-10
- **Per-bus schedulers with exact µs timing** (`js/core/bus_scheduler.js`): 1553-family buses run a BC minor/major frame table (80 Hz minor, 10 Hz major), CAN arbitrates by identifier with queueing latency, AS5643 runs a TDMA plan; logs and the scope show true µs times while packet animation stays slowed for visibility.
- **Aperiodic queue and frame overruns**: event messages go out only when enqueued (immediate or spare-time policy); an overfull minor frame is logged as an overrun and pushes the next frame late.
- **Bus load meters and frame timeline** on the Wire tab (last/peak load, overrun and spare-queue counts, clickable per-frame transactions), plus a **scope and logic analyser** with zoom and pan built from bit-level wire traces; the Bus Log's **Scope** button opens any logged frame on the scope.
- **Decoder** shows 1553 mode codes, RT→RT transfers, status-word bits, broadcast, RT no-response and retries, and CAN error frames.
- **Grouped fault toolkit**: per-bus faults (cut A/B, missing terminator, noise, BC failure, CAN short/terminator) and per-node faults (no response, stub open, gateway failure, power off), with backup BC takeover after 3 missed minor frames; powering off or load-shedding a bus's BC now silences that bus and starts the same takeover, and power back returns control. Legacy fault ids keep working and are a no-op on vehicles without that protocol.
- **Multi-page crew displays and a caution/warning panel** (DATA LOST, STALE, bus FAILED / ON BACKUP, BC SILENT / BACKUP BC, FRAME OVERRUN, LOAD SHED); the Wire tab bus cards show the same BC SILENT / BACKUP BC state.
- **Stick / drive pad** feeding flight-control or drive inputs onto the buses.
- **Scenario player** with per-step focus (nodes and buses), camera, frame selection, waitFor conditions and evidence prompts, plus a headless scenario runner used by the tests.
- Added four guided bus-architecture and fault/timing scenarios each for the Typhoon and UH-60, including per-bus focus, RT-to-RT scope selections, bus load/overrun evidence, BC takeover, and no-response retries.
- Added illustrative 1553-family broadcast mode-code 17 sync traffic at 10 Hz, explicit RT_BC / BC_RT / RT_RT transfers, and event-only 32-word maintenance dumps for the Typhoon and UH-60.
- Added a WARNING while a bus controller is silent and a BACKUP BC CAUTION after takeover; documented the instruments and the 80 Hz minor / 10 Hz major schedule.

## v2.2.0 — 2026-12-10
- **Eurofighter Typhoon re-proportioned from the standalone `avionics-databus-sim` model** (`js/scene/model_builder.js`): fuselage stations, canopy, chin intake, wing and canard planforms, fin, nozzles and DASS pods now use that repo's dimensions, mapped into this viewer as `x' = 0.66·x + 0.37`, `y',z' = 0.66·(y,z)`. Span-to-length is back to the real 0.69 (it was 0.81 in v2.1.0, which made the delta look stubby), and the fuselage uses the old repo's slab-sided superellipse sections (`n = 2.6`, new `st.n` option in `addLoftedBody`).
- **External stores on 13 hardpoints**, with one representative loadout per variant: Tranche 3A swing-role (4 Paveway IV, 3 Meteor, 2 ASRAAM, Litening, 2 tanks), Tranche 4 deep strike (2 Storm Shadow, 3 Meteor, 2 ASRAAM, Litening, centreline tank) and T3 two-seat ferry (3 tanks, 2 ASRAAM). The centreline station sits aft of the chin intake so its tank no longer cuts through it. A new **Stores** toolbar button shows or hides them; it only appears on vehicles that carry stores.
- **Retractable refuelling probe** (shown retracted) and **EJ200 afterburner plumes** that light past the same 85% reheat gate the DECU message reports.
- DASS EW node moved to `[-2.1, 0.1, 2.8]` so it sits over the re-proportioned wing.
- UI smoke test captures the Tranche 3A and T3 loadouts and checks the Stores button is shown only where stores exist.

## v2.1.0 — 2026-12-08
- **Sculptural 3D Vehicle Silhouettes across all 12 platforms** (`js/scene/model_builder.js` & `js/scene/viewport.js`):
  - Replaced blocky cylinder/box primitives with multi-station lofted fuselages + blueprint bulkhead station ribs (`addLoftedBody`), beveled side/top silhouettes with wheel-arch cutouts (`makeSideExtrude` / `makeTopExtrude`), swept airfoil-section 3D wings (`addSweptWingPair`), sloped-front wrapped continuous tank tracks (`makeWrappedTrack`), and detailed alloy-rim wheels (`makeDetailedWheel`).
  - Distinct real-world profiles for Eurofighter Typhoon (ogive radome, chin splitter intake, compound delta, canards, DASS pods), F-35 Lightning II (sharp hexagonal stealth chines, DSI intakes, canted twin tails, EOTS prism, F-35B open LiftFan hatch), Ford Ranger Wildtrak (wheel arches, raked cab, swept sports bar, running boards), UH-60 Black Hawk, C-17 Globemaster III (beaver-tail cargo ramp, cheek sponsons, swept high wing + blended winglets, T-tail), C-130J Super Hercules, CH-47 Chinook, HMMWV M1151 slantback, M113/AMPV, Stryker 8×8 DVH, M2 Bradley, and M1A2 SEPv3 Abrams (82° glacis, faceted wedge turret, 7-wheel wrapped tracks).

## v2.0.0 — 2026-12-08
- **Ported Eurofighter Typhoon, F-35 Lightning II, and Ford Ranger Wildtrak (PX2/PX3)** into Vehicle Bus Explorer as pluggable Vehicle Packs (`js/vehicles/companion_packs.js`), expanding the common viewer to **12 vehicle families (44 hot-swappable variants)** and **10 wire-level protocols** while leaving the original standalone repos completely untouched.
- **4 new wire-level protocol engines** in `js/core/bus_protocols.js`, `js/core/sim_engine.js`, `js/ui/decoder_view.js`, and `js/ui/wire_scope.js`:
  - `STANAG 3910` (EFAbus 1 Mbps 1553B copper LS + 20 Mbps 850nm optical burst + CRC-16 CCITT `0x1021` + dual optical star `A→B` failover).
  - `SAE AS5643` (IEEE 1394b S400b `tcode=0xA`, IEEE 1394 MSB-first CRC-32 `0x04C11DB7`, Vertical Parity Check `VPC`, and active **self-healing loop** where Break #1 heals onto `STBY` and Break #2 splits the ring).
  - `2GFC` Fibre Channel (`FC-PH` 2.125 GBd dual ICP switch `SW-A`/`SW-B` failover + CRC-32).
  - `ISO 11898 11-bit CAN` (Ford Ranger `HS-CAN1`/`HS-CAN2`/`HS-CAN3` 500k + `MS-CAN` 125k, real `CRC-15` `0x4599`, ISO 11898 bit stuffing, TEC/REC fault confinement, and strict `GWM` gateway forwarding to the IPC Cluster).
- **3 new procedural Three.js r170 3D models** in `js/scene/model_builder.js`: Eurofighter Typhoon (compound delta + forward canards + chin intake + twin EJ200 + T3 extended canopy), F-35 Lightning II (`F-35A` CTOL, `F-35B` STOVL LiftFan hatch & canted 3BSM, `F-35C` wide carrier wing), and Ford Ranger Wildtrak double-cab pickup with sports bar & roof rails.
- Expanded `tests/core_test.mjs` (16 assertions across all 10 protocols & 44 variants) and `tests/ui_smoke.mjs` (Playwright WebGL E2E across all 12 vehicles).

## v1.0.0 — 2026-12-08
- Initial release of **Vehicle Bus Explorer** — common 3D multi-protocol databus viewer matching the Typhoon, F-35, and Ford Ranger explorer layout.
- Implemented 6 wire-level protocol engines: `MIL-STD-1553B`, `ARINC 429`, `SAE J1939 (CAN 2.0B + CRC-15 + ISO 11898 bit stuffing)`, `MIL-STD-1760E (Word 31 checkword + interlocks)`, `GbE / VICTORY / CMOSS`, and `ARINC 818 / Fiber`.
- Shipped all 9 modular military vehicle families (35 hot-swappable variants) as pluggable Vehicle Packs with procedural Three.js r170 animated 3D models, live glowing bus packets, bus-fed Crew MFD, bit decoder, physical-layer oscilloscope, fault injection, and narrated walkthrough scenarios.
- Added pure Node.js unit & simulation test suite (`tests/core_test.mjs`).
