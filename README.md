# Vehicle Bus Explorer

A unified, pluggable 3D multi-protocol vehicle databus simulator combining **12 vehicle platforms (44 hot-swappable variants)** and **10 wire-level bus protocols** in one zero-build static web app — including full ports of **Eurofighter Typhoon**, **F-35 Lightning II**, and **Ford Ranger Wildtrak (PX2/PX3)** alongside 9 military air & ground families.

**Live Demo (GitHub Pages):** https://stephenwil.github.io/vehicle-bus-explorer/

Watch live packets travel across color-coded 3D bus harnesses inside X-ray/solid vehicles (vendored **Three.js r170**), inspect every frame bit-by-bit, inject real physical & protocol faults, and run narrated walkthrough scenarios.

## Run Locally

```bash
python3 -m http.server 8432 --directory .
# Open http://localhost:8432/
```

Deep links work out of the box:
- `?vehicle=typhoon&variant=tranche4_ecrs&scenario=typhoon_3910_star`
- `?vehicle=f35&variant=f35b&scenario=f35_loop_heal`
- `?vehicle=ranger&variant=px3_wildtrak&scenario=ranger_gwm_gateway`
- `?vehicle=uh60&variant=mh60m_dap&scenario=uh60_1553_failover`
- `?vehicle=typhoon&variant=tranche3a&scenario=typhoon_bus_load`
- `?vehicle=uh60&variant=uh60m&scenario=uh60_bc_takeover`
- `?vehicle=abrams&variant=m1a2_sepv3_trophy&scenario=abrams_full_killchain`
- `?vehicle=stryker&variant=mshorad&scenario=stryker_mshorad_cue`

## Included Platforms (12 Families · 44 Variants · 10 Protocols)

| Domain | Platform | Protocols Simulated | Power Rail |
| :--- | :--- | :--- | :--- |
| **Air** | **Eurofighter Typhoon** (`Tranche 3A`, `Tranche 4 ECRS AESA`, `T3 Two-Seat`) | `STANAG 3910 (EFAbus 1M+20M Optical)`, Quad `1553B FCS`, `1760E`, `ARINC 429` | `MIL-STD-704E` (80–95 kVA) |
| **Air** | **F-35 Lightning II** (`F-35A CTOL`, `F-35B STOVL LiftSystem`, `F-35C Carrier`) | `SAE AS5643 (1394b Self-Healing VSN)`, `2GFC Fibre Channel`, `1760E` | `MIL-STD-704F` (270V DC · 80–88 kW) |
| **Air** | **UH-60 Black Hawk** (`UH-60M`, `MH-60M DAP`, `HH-60W`, `MH-60R`, `VH-60N`) | `MIL-STD-1553B`, `ARINC 429`, `GbE CAAS`, `ARINC 818`, `MIL-STD-1760E` | `MIL-STD-704F` (90–110 kVA) |
| **Air** | **C-17 Globemaster III** (`Block 18`, `Medevac`, `JPADS Airdrop`) | Quad `1553B EFCS`, `ARINC 429` PW2040, `GbE SATCOM`, `ARINC 818` | `MIL-STD-704E` (360 kVA) |
| **Air** | **C-130J Super Hercules** (`C-130J-30`, `AC-130J Ghostrider`, `MC-130J`, `HC-130J`) | `1553B`, `ARINC 429`, `GbE Mission Pallet`, `ARINC 818`, `1760E` | `MIL-STD-704F` (240–280 kVA) |
| **Air** | **CH-47 Chinook** (`CH-47F Block II`, `MH-47G Block II`, `CH-47F ER`) | `1553B DAFCS`, `ARINC 429`, `GbE CAAS`, `ARINC 818` TF/TA | `MIL-STD-704F` (80–100 kVA) |
| **Ground** | **HMMWV (Humvee)** (`M1151A1 CROWS`, `M998`, `M1097 Avenger`, `M1152A1`) | `SAE J1939 CAN`, `1553B`, `GbE VICTORY`, `ARINC 818`, `1760E` | `MIL-STD-1275E` (200–450 A) |
| **Ground** | **M113 / AMPV** (`AMPV M1283`, `M113A3`, `M1064A3 Mortar`, `M577A3`) | `SAE J1939`, `1553B`, `10GbE CMOSS/OpenVPX`, `ARINC 818` DVE | `MIL-STD-1275E` (200–400 A) |
| **Ground** | **Stryker 8×8** (`M1256A1 DVH`, `M-SHORAD Sgt Stout`, `Dragoon`, `M1134`) | `SAE J1939`, `1553B`, `10GbE VICTORY/CMOSS`, `ARINC 818` AESA, `1760E` | `MIL-STD-1275E` (910 A / 25.5 kW) |
| **Ground** | **M2 Bradley / MLRS** (`M2A4`, `M2A3`, `M3A3 CFV`, `M270A2 MLRS`) | `1553B`, `1760E` TOW/GMLRS, `SAE J1939`, `GbE VICTORY`, `ARINC 818` | `MIL-STD-1275E` (400–450 A) |
| **Ground** | **M1 Abrams** (`M1A2 SEPv3 + Trophy`, `SEPv3`, `SEPv2`, `M1150 ABV`) | `1553B`, `1760E` 120mm ADL, `SAE J1939` AGT1500, `10GbE VICTORY/Trophy`, `ARINC 818` | `MIL-STD-1275E` (1,000 A / 28 kW) |
| **Civil** | **Ford Ranger Wildtrak** (`PX3 2.0 Bi-Turbo`, `PX2 3.2L TDCi`, `Next-Gen CAN-FD`) | `ISO 11898 11-bit CAN` (`HS-CAN1`, `HS-CAN2`, `HS-CAN3`, `MS-CAN 125k` + `GWM` Gateway) | `ISO 16750` (12V · 210–250 A) |

## What You Can Do

- **3D X-Ray & Live Packet Flow:** Orbit any vehicle in solid or X-ray mode, toggle protocol layers, click any LRU/ECU box, and watch glowing packets travel along dual-channel 3D bus splines (`Real-time`, `Slow-mo ÷10/÷100/÷1000`, `Pause`, `Step Frame`).
- **Bus-Fed Crew Display / IPC Cluster:** Renders *only* data actually received over the simulated buses (with millisecond ages and `STALE` flags when links, optical stars, self-healing loops, or the Ford Ranger GWM gateway fail).
- **10-Protocol Bit-Accurate Frame Decoder:** Inspect `MIL-STD-1553B` 20-bit words + odd parity, `STANAG 3910` 1M LS + 20M Optical CRC-16 CCITT, `SAE AS5643` IEEE 1394b `tcode=0xA` + Header/Data CRC-32 + Vertical Parity Check (`VPC`), `2GFC` Fibre Channel, `ARINC 429` 32-bit octal labels/SSM, `SAE J1939` (29-bit) & `ISO 11898` (11-bit) CAN with real `CRC-15` (`0x4599`) and yellow bit-stuffing strips, `MIL-STD-1760E` Word 31 two's-complement checkword + safety interlocks, `GbE/VICTORY` VLAN/UDP + CRC-32, and `ARINC 818` ADVP fiber containers — plus a live **Flip 1 Wire Bit** integrity test on every protocol.
- **Wire & Power Oscilloscope:** Click any bus to view its live frame slot timeline and physical-layer waveform (Manchester II, STANAG 3910 1M→20M hybrid trace, ±10V Bipolar RZ, differential `CAN-H/CAN-L` with ground-short and missing-120Ω ringing distortion, or S400b/2GFC/GbE optical eye diagram) alongside the `MIL-STD-704` / `MIL-STD-1275` / `ISO 16750` load-shedding bar.
- **Pluggable Vehicle Pack Architecture:** Add any new vehicle by exporting a declarative pack in `js/vehicles/` and importing it in `js/vehicles/index.js` — zero changes to the shared shell.

## Instruments & Walkthroughs

The **Bus Log** and **Decoder** expose each transfer type; the **Wire & Timing** view pairs the selected frame's waveform with a minor-frame timeline and load meter. The Typhoon and UH-60 teaching packs demonstrate RT-to-RT, BC-to-RT and RT-to-BC transfers, 10 Hz broadcast mode-code 17 synchronisation, and a 32-word maintenance message that can be queued in spare time or sent as an immediate burst. Their 1553-family schedules use 12.5 ms minor frames (80 Hz) grouped into 100 ms major frames (10 Hz).

Four new guided scenarios per platform tour the buses, contrast spare-time loading with an overrun, follow primary-to-backup BC takeover, and show a no-response timeout, alternate-channel retry and stale-signal age. Scenario captions identify the evidence to inspect; select/scope actions take the viewer to the relevant frame.

These vehicle networks and message details are illustrative teaching models, not operational avionics documentation or flight-control guidance.

## Companion Standalone Repositories

The standalone single-vehicle explorers remain completely independent and untouched:
- **Eurofighter Typhoon:** `stephenwil/avionics-databus-sim`
- **F-35 Lightning II:** `f35-avionics-explorer`
- **Ford Ranger Wildtrak:** `stephenwil/ford-ranger-can-explorer`

## Tests

```bash
node tests/core_test.mjs
```

## Licence

MIT. Vendored `three.module.min.js` and `OrbitControls.js` (r170) are MIT-licensed by the Three.js authors.
