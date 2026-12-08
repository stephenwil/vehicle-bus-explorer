# Changelog

## v1.0.0 — 2026-12-08
- Initial release of **Vehicle Bus Explorer** — common 3D multi-protocol databus viewer matching the Typhoon, F-35, and Ford Ranger explorer layout.
- Implemented 6 wire-level protocol engines: `MIL-STD-1553B`, `ARINC 429`, `SAE J1939 (CAN 2.0B + CRC-15 + ISO 11898 bit stuffing)`, `MIL-STD-1760E (Word 31 checkword + interlocks)`, `GbE / VICTORY / CMOSS`, and `ARINC 818 / Fiber`.
- Shipped all 9 modular military vehicle families (35 hot-swappable variants) as pluggable Vehicle Packs with procedural Three.js r170 animated 3D models, live glowing bus packets, bus-fed Crew MFD, bit decoder, physical-layer oscilloscope, fault injection, and narrated walkthrough scenarios.
- Added pure Node.js unit & simulation test suite (`tests/core_test.mjs`).
