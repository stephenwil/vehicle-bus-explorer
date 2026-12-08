# Changelog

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
