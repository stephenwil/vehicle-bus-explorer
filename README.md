# Vehicle Bus Explorer

A common, pluggable 3D multi-protocol vehicle databus simulator — companion to **Typhoon (`avionics-databus-sim`)**, **F-35 (`f35-avionics-explorer`)**, and **Ford Ranger (`ford-ranger-can-explorer`)**.

Watch live packets travel across color-coded 3D bus harnesses inside 9 modular military air & ground vehicle families (35 hot-swappable variants), inspect every frame bit-by-bit, inject real bus/power faults, and run narrated walkthrough scenarios — all in a zero-build static web app with vendored **Three.js r170**.

## Run It

```bash
python3 -m http.server 8432 --directory .
# Open http://localhost:8432/
```

Deep links work out of the box:
- `?vehicle=uh60&variant=mh60m_dap&scenario=uh60_1553_failover`
- `?vehicle=abrams&variant=m1a2_sepv3_trophy&scenario=abrams_full_killchain`
- `?vehicle=stryker&variant=mshorad&scenario=stryker_mshorad_cue`
- `?vehicle=hmmwv&variant=m1151_crows&scenario=hm_can_busoff`

## Included Platforms (9 Families · 35 Variants)

| Domain | Platform | Protocols Simulated | Power Rail |
| :--- | :--- | :--- | :--- |
| **Air** | **UH-60 Black Hawk** (`UH-60M`, `MH-60M DAP`, `HH-60W`, `MH-60R`, `VH-60N`) | `MIL-STD-1553B`, `ARINC 429`, `GbE CAAS`, `ARINC 818`, `MIL-STD-1760E` | `MIL-STD-704F` (90–110 kVA) |
| **Air** | **C-17 Globemaster III** (`Block 18`, `Medevac`, `JPADS Airdrop`) | Quad `1553B EFCS`, `ARINC 429` PW2040, `GbE SATCOM`, `ARINC 818` | `MIL-STD-704E` (360 kVA) |
| **Air** | **C-130J Super Hercules** (`C-130J-30`, `AC-130J Ghostrider`, `MC-130J`, `HC-130J`) | `1553B`, `ARINC 429`, `GbE Mission Pallet`, `ARINC 818`, `1760E` | `MIL-STD-704F` (240–280 kVA) |
| **Air** | **CH-47 Chinook** (`CH-47F Block II`, `MH-47G Block II`, `CH-47F ER`) | `1553B DAFCS`, `ARINC 429`, `GbE CAAS`, `ARINC 818` TF/TA | `MIL-STD-704F` (80–100 kVA) |
| **Ground** | **HMMWV (Humvee)** (`M1151A1 CROWS`, `M998`, `M1097 Avenger`, `M1152A1`) | `SAE J1939 CAN`, `1553B`, `GbE VICTORY`, `ARINC 818`, `1760E` | `MIL-STD-1275E` (200–450 A) |
| **Ground** | **M113 / AMPV** (`AMPV M1283`, `M113A3`, `M1064A3 Mortar`, `M577A3`) | `SAE J1939`, `1553B`, `10GbE CMOSS/OpenVPX`, `ARINC 818` DVE | `MIL-STD-1275E` (200–400 A) |
| **Ground** | **Stryker 8×8** (`M1256A1 DVH`, `M-SHORAD Sgt Stout`, `Dragoon`, `M1134`) | `SAE J1939`, `1553B`, `10GbE VICTORY/CMOSS`, `ARINC 818` AESA, `1760E` | `MIL-STD-1275E` (910 A / 25.5 kW) |
| **Ground** | **M2 Bradley / MLRS** (`M2A4`, `M2A3`, `M3A3 CFV`, `M270A2 MLRS`) | `1553B`, `1760E` TOW/GMLRS, `SAE J1939`, `GbE VICTORY`, `ARINC 818` | `MIL-STD-1275E` (400–450 A) |
| **Ground** | **M1 Abrams** (`M1A2 SEPv3 + Trophy`, `SEPv3`, `SEPv2`, `M1150 ABV`) | `1553B`, `1760E` 120mm ADL, `SAE J1939` AGT1500, `10GbE VICTORY/Trophy`, `ARINC 818` | `MIL-STD-1275E` (1,000 A / 28 kW) |

## What You Can Do

- **3D X-Ray & Live Packet Flow:** Orbit any vehicle in solid or X-ray mode, toggle protocol layers, click any LRU/ECU box, and watch glowing packets travel along dual-channel 3D bus splines (`Real-time`, `Slow-mo ÷10/÷100/÷1000`, `Pause`, `Step Frame`).
- **Bus-Fed Crew Display:** The MFD renders *only* data actually received over the buses, with millisecond ages and `STALE` flags when links or nodes fail.
- **Bit-Accurate Protocol Decoder:** Inspect `MIL-STD-1553B` 20-bit words + odd parity, `ARINC 429` 32-bit octal labels/SSM, `SAE J1939` 29-bit extended frames with real `CRC-15` (`0x4599`) and ISO 11898 bit stuffing, `MIL-STD-1760E` Word 31 two's-complement checkword + safety interlocks, `GbE/VICTORY` VLAN/UDP + CRC-32, and `ARINC 818` ADVP fiber containers — plus a live **Flip 1 Wire Bit** integrity test.
- **Wire & Power Oscilloscope:** Click any bus to view its live frame slot timeline and physical-layer waveform (Manchester II, ±10V Bipolar RZ, differential `CAN-H/CAN-L` with ground-short and missing-120Ω ringing distortion, or optical eye diagram) alongside the `MIL-STD-704` / `MIL-STD-1275` load-shedding bar.
- **Pluggable Vehicle Pack Architecture:** Add Typhoon, F-35, Ford Ranger, or any new vehicle by exporting a declarative pack in `js/vehicles/` and importing it in `js/vehicles/index.js` — zero changes to the shared shell.

## Tests

```bash
node tests/core_test.mjs
```

## Licence

MIT. Vendored `three.module.min.js` and `OrbitControls.js` (r170) are MIT-licensed by the Three.js authors.
