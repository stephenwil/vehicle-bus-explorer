# Teaching depth for every vehicle, and models that look like the vehicle

Status: approved by Stephen · 2026-12-10

## Intent

Vehicle Bus Explorer is for Stephen's own learning and for **teaching other people** how military
(and one civil) vehicle databuses work. Today it is wide but shallow: 12 vehicles, 44 variants,
10 protocols, but only 18 guided scenarios (most vehicles have one), 4–6 messages per vehicle, and
procedural models that are recognisable at best. The older standalone Typhoon explorer
(`stephenwil/avionics-databus-sim`, `avsim/webui/typhoon_3d.html`) is the opposite: one aircraft,
14 guided scenarios, real 1553 timing, an oscilloscope and logic analyser, bus loading, cockpit
pages, fuel gauging, refuelling, stores and icing.

The goal is for **every vehicle to have that depth**, and for every model to **look like the
real vehicle**.

## Goals

1. Every vehicle offers the same set of bus-teaching instruments, so a learner can switch vehicle
   and find the same tools in the same places.
2. Every vehicle has **6–10 guided scenarios**, each teaching one bus idea through that vehicle's
   real job.
3. Every vehicle model is recognisable as the real vehicle at a glance, from any camera preset.
4. Then, one vehicle at a time, a **signature system** that the buses carry (Typhoon first, ported
   from the old repo).

## Non-goals

- Real interface control documents. Addresses, subaddresses, labels, schedules and data stay
  illustrative, as now, and the app says so.
- Flight or vehicle dynamics beyond what the scenarios need (simple plant model as today).
- A build step. It stays a zero-build static site on GitHub Pages.

## Anti-goals (would be a failure even if it works)

- Scenarios that only say "fault injected, now it's STALE" without showing *why* on the wire.
  Every scenario must point the learner at evidence: a scope trace, a log row, a decoded word,
  a load meter, a stale value with its age.
- Models that look realistic but hide the inside. X-Ray must still show the LRUs and cables clearly.
- Mixed models that look like a jumble. Licensed and procedural models must share one look.
- Breaking the public repo's licence hygiene (see Constraints).

## Constraints

- Static ES modules + Three.js r170, no bundler. Must keep working headless (SwiftShader) for the
  existing `tests/core_test.mjs` and `tests/ui_smoke.mjs`.
- Public repo: any third-party model must be CC0 or CC-BY (my call: no NC, ND or SA, so the repo
  stays simply reusable), with attribution in `CREDITS.md` and in the app's About panel.
- Page weight: a vehicle's model should load lazily and stay under ~5 MB (glTF/GLB with Draco or
  meshopt compression where it helps).
- Content ported from the private `avionics-databus-sim` may be made public (Stephen, 2026-12-10).
  It is built from public sources and says so; keep its confidence labels (public / secondary /
  modelling assumption) and its "illustrative" notes when porting.
- Model sourcing uses Sketchfab's download API with Stephen's own token, requested through a
  secure prompt when Part 2 starts; the token is never written to the repo or logs.
- `+X` nose/front, `+Y` up, `+Z` starboard/right in the viewer; imported models are normalised to it.

## Approaches considered

**Depth**

- **A. Bus-first:** shared instruments plus 6–10 scenarios per vehicle. Consistent teaching,
  lighter vehicle stories.
- **B. Systems-first:** a bespoke subsystem per vehicle. Rich, but ~12 separate builds and uneven
  bus lessons.
- **C. Both, staged (chosen):** A across all 12, then B one vehicle at a time, Typhoon first.
  Chosen because teaching needs the same tools everywhere first; signature systems then add story.

**Models**

- **1. Procedural from published drawings:** no licensing, consistent look, recognisable but not
  photographic.
- **2. Licensed model files:** most realistic, uneven coverage and style, credits, per-model LRU
  placement.
- **3. Mix (chosen):** licensed files where a good CC0/CC-BY one exists, procedural-from-drawings
  where not. Chosen for the most realism overall; the "jumble" risk is handled by a shared
  material treatment (below).

## Design

### Part 1 — Shared bus-teaching core (all vehicles)

Ports and generalises the old repo's instruments into the common viewer. Each is
protocol-aware through `js/core/bus_protocols.js`, so it works on every vehicle.

1. **Real bus timing.** Replace the free-running `periodMs` messages in `sim_engine.js` with a
   per-bus **schedule**: for 1553B / 1760E / STANAG 3910 a bus-controller minor/major frame
   (e.g. 80 Hz minor, 10 Hz major as in the old repo), with true word timings (command word,
   RT response gap, status word, inter-message gap); for CAN/J1939 priority arbitration; for
   ARINC 429 free-running label rates; for AS5643 the STOF frame and pre-allocated offsets; for
   Ethernet-family buses a BAG/period per flow. Packet motion stays slowed for visibility; logs
   show true microsecond timing.
2. **Bus load and frame overruns.** Load meter per bus, per-message share, frame overrun detection
   and a timeline strip of minor frames.
3. **Oscilloscope + logic analyser.** Extend `wire_scope.js` from a waveform sketch to the old
   repo's scope: Manchester II bi-phase for 1553 with sync patterns, ARINC 429 bipolar RZ, CAN
   differential with stuff bits, optical burst envelope for 3910; plus a logic-analyser lane view
   decoded into fields. Click a log row to scope that exact message.
4. **Word-level decoder** (exists) gains: mode codes, broadcast, RT→RT transfers, status-word bits
   (Message Error, Service Request, Busy, Terminal Flag), CAN error frames, 429 SSM/SDI.
5. **Crew displays fed only by the bus** (exists) become multi-page like the old MHDD (e.g. ENG,
   FUEL, NAV, SMS/weapons, BUS) with per-value age, plus a **caution/warning panel** driven by
   what the buses report.
6. **Fault toolkit**, same set on every vehicle where the protocol allows: cut Bus A / B, cut
   stub, terminating-resistor loss, babbling terminal, bus-controller failure and backup-BC
   takeover, RT no-response, bit errors / noise, CAN bus-off, gateway failure, power loss,
   connector (stub) open on a single LRU.
7. **Inceptors / free control** (from the old HOTAS): throttle, attitude or drive controls so a
   learner can make the data change and watch it flow.
8. **Scenario player upgrade:** steps can highlight a node or bus, move the camera, pick a log row,
   open the scope on a message, and wait for a condition ("when Bus B takes over…") instead of only
   "Next". Scenarios are deep-linkable (`?scenario=`) as today.

### Part 2 — Models that look like the vehicle

1. **Sourcing.** For each of the 12 vehicles (and visible variant differences), search CC0/CC-BY
   sources for a usable model; record source URL, author, licence and any changes in `CREDITS.md`.
   Where none is usable, rebuild the procedural model from published three-view drawings and
   dimensions (as v2.2.0 did for the Typhoon from the old repo).
2. **Pipeline.** Blender (installed) in background mode: import, clean up, normalise axes, units
   and scale to the viewer frame, strip interiors that would hide LRUs, decimate to a budget,
   export GLB. Scripted, so it is repeatable; source files and outputs stay out of the repo except
   the final GLB.
3. **One look.** Imported and procedural models get the same treatment: X-Ray translucent hull +
   edge lines, Solid mode in one palette. Original textures may be dropped in favour of this.
4. **Variants.** Variant differences (e.g. MH-60M DAP stub wings, F-35B lift fan door, Stryker
   M-SHORAD turret, Typhoon stores) are add-on parts on top of the base model, as today.
5. **LRU placement.** Each vehicle's node `pos` is re-checked against its new model so boxes sit
   inside the right bay; a debug overlay shows node boxes against the hull.
6. **Animation hooks** kept: rotors, props, turret/gun, wheels, reheat, stores.

### Part 3 — Scenarios: 6–10 per vehicle

Each vehicle gets a scenario set that covers, through its own mission:

- *How the buses fit together* (tour: which bus does what, who is the controller)
- one **normal transaction** examined on the scope and decoder
- **redundancy / failover** on its main bus
- a **cross-bus** path (gateway, bridge, RT on two buses) and what happens when it breaks
- **timing / loading** (a frame overrun, a priority inversion, a 429 rate too slow)
- a **misbehaving terminal** (babbler, no-response, bit errors)
- **power** effects (load shed, generator/APU)
- 1–3 **mission stories** unique to the vehicle (e.g. Black Hawk MEDEVAC hoist, Abrams
  sight-to-gun handoff and Trophy reaction time, C-17 airdrop, Bradley hunter-killer, Ranger
  gateway forwarding)

Each step names the evidence to look at. Buses and messages are extended per vehicle so the
scenarios have real traffic to show (expect 8–15 messages per vehicle instead of 4–6).

### Part 4 — Signature systems, one vehicle at a time

Typhoon first: port fuel system and gauging (tanks, probes, densitometer, attitude correction),
air-to-air refuelling (probe extends, tanker), loadout switching and weapon release sequences over
1760, ice detection. Later vehicles in an order Stephen picks.

### Order of work (my call)

1. Part 1 core (timing, load, scope/logic analyser, decoder, displays, faults, scenario player),
   proven on two vehicles (Typhoon, Black Hawk).
2. Part 2 models for all 12 (so screenshots and LRU positions settle before scenarios are written).
3. Part 3 scenarios, vehicle by vehicle.
4. Part 4 signature systems, Typhoon first.

Each step ships as its own tagged release with tests and refreshed screenshots.

### Testing

- `core_test.mjs` grows per protocol: schedule timing, load calculation, overrun detection,
  BC takeover, mode codes, RT→RT.
- A scenario runner test plays every scenario headless and checks each step's expected condition
  (e.g. "Bus B active", "torque STALE") actually happens.
- `ui_smoke.mjs` loads every vehicle/variant model, asserts it loaded within budget, and captures
  QA screenshots.

## Left to the builder

- Exact page layout of the new instruments within the existing tab bar.
- Per-protocol timing constants beyond those in the standards.
- Which public drawings and dimensions to trace for procedural models.
- Draco vs meshopt compression.
