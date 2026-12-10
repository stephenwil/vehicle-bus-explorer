# Part 1 — Shared Bus-Teaching Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every vehicle the same bus-teaching instruments (real bus timing, load and overruns, scope and logic analyser, richer decoder, multi-page bus-fed displays with a warning panel, a full fault toolkit, a stick/pad control and an upgraded scenario player), proven on the Typhoon and Black Hawk.

**Architecture:** Timing moves out of `BusSimEngine`'s free-running `periodMs` loop into a new pure module, `js/core/bus_scheduler.js`, with one scheduler kind per protocol family. The engine asks each bus's scheduler for the transactions due in a time window and transmits them with exact timestamps. New pure modules (`wire_trace.js`, `warnings.js`, `fault_catalog.js`, `scenario_runner.js`) hold logic that Node tests can reach; the UI files only draw.

**Tech Stack:** Static ES modules, Three.js r170 (vendored), Node 20+ `node:assert` tests, Playwright-core headless smoke test (`tests/ui_smoke.mjs`). No bundler, no npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-10-teaching-depth-and-models-design.md` (Part 1).

## Global Constraints

- Zero-build static site on GitHub Pages; no new runtime dependencies.
- Must keep working headless (SwiftShader) for `tests/core_test.mjs` and `tests/ui_smoke.mjs`.
- Addresses, subaddresses, labels, schedules and data stay **illustrative**; the app says so.
- Every scenario step must point the learner at evidence (scope trace, log row, decoded word, load meter, stale value with age).
- Vehicle frame: `+X` nose/front, `+Y` up, `+Z` starboard/right.
- Existing fault ids (`cut_1553_a`, `cut_1553_b`, `cut_efabus_a/b`, `as5643_cut1/2`, `fc_sw_a/b`, `can_short`, `can_term`, `gbe_switch`, `fiber_cut`, `stores_cut`, `gwm_fail`, `babbler`, `gen_fail`, `power_off:<node>`) keep working, so the 18 existing scenarios still run.
- Packet animation stays slowed for visibility; logs and the scope show true µs timing.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Tick size must not change what is sent.** Advancing the sim by one 0.08 s step or by 80 × 1 ms steps (pause/step frame, 1×/10×/100× dilation) must produce the same transactions with the same timestamps. Test in Task 1.
2. **Switching vehicle or variant mid-scenario or mid-fault** must leave no stale scheduler state, aperiodic queue or fault effects. Test in Task 2.
3. **A bus whose every source is off, shed or isolated** reports 0% load, no NaN, no overrun, and the UI draws it. Test in Task 2.
4. **Sustained overload** (immediate bursts every frame) keeps frames advancing, counts every overrun, and never loops forever or starves the fire guard. Test in Task 2.
5. **A fault id for a bus or node this variant lacks** (scenario written for another variant) is a no-op returning `false`, never a throw. Test in Task 7.

---

## File Structure

| File | Responsibility |
|---|---|
| `js/core/bus_scheduler.js` (new) | Per-bus schedulers: `bc_frame` (1553B, 1760E, STANAG 3910 LS), `can_arb` (J1939, CAN11), `periodic` (ARINC 429, GBE, FC, ARINC 818), `tdma` (AS5643). Timing constants. Load, frame and overrun stats. Aperiodic queue. |
| `js/core/sim_engine.js` (modify) | Uses schedulers instead of `this.schedule`; transmits with exact `ts`; 1553 transfer types; parametrised faults; exposes `getBusTiming`, `queueAperiodic`. |
| `js/core/bus_protocols.js` (modify) | 1553 mode codes, broadcast, RT→RT, status-word decode, no-response; CAN error frame encoder. |
| `js/core/wire_trace.js` (new) | `frameToTrace(frame)`: level samples + decoded field spans for scope and logic analyser. |
| `js/core/fault_catalog.js` (new) | Generates per-bus / per-node fault definitions from a config, merged with pack faults. |
| `js/core/warnings.js` (new) | Caution/warning list computed only from bus-delivered data and bus-reported states. |
| `js/core/scenario_runner.js` (new) | Headless scenario runner used by tests; shared step semantics (`action`, `waitFor`, `expect`). |
| `js/ui/wire_scope.js` (modify) | Load meter, minor-frame timeline, scope and logic analyser drawn from `wire_trace`. |
| `js/ui/decoder_view.js` (modify) | Mode codes, broadcast, RT→RT, status-bit table, no-response, CAN error frame. |
| `js/ui/display_canvas.js` (modify) | Multi-page MFD (pages per domain) + warning panel. |
| `js/ui/app.js`, `index.html` (modify) | Scope button in Bus Log, display page buttons, warning panel, fault grid by group, inceptor pad, scenario player upgrade. |
| `js/scene/viewport.js` (modify) | `focus({ nodes, buses })` dims everything else; `null` clears. |
| `js/vehicles/companion_packs.js`, `js/vehicles/air_packs.js` (modify) | Typhoon and UH-60 data: transfer types, backup BCs, sync broadcasts, maintenance dumps, new scenarios. |
| `tests/harness.mjs` (new), `tests/run_all.mjs` (new), `tests/*_test.mjs` (new) | Shared `test()` helper; one test file per new module; `run_all` runs every file, including the existing `core_test.mjs`. |

---

### Task 1: Bus schedulers with exact timing

**Files:**
- Create: `js/core/bus_scheduler.js`, `tests/harness.mjs`, `tests/run_all.mjs`, `tests/scheduler_test.mjs`
- Modify: `js/core/sim_engine.js` (`loadVehicle` schedule build, `_advanceSim` firing loop, `stepOneFrame`, `_transmitMessage` gains `ts`)

**Interfaces:**
- Produces, from `bus_scheduler.js`:
  - `export const TIMING = { MINOR_US: 12500, MINORS: 8, IMG_US: 10, RESP_US: 8, WORD_US: 20, NO_RESP_US: 14, TDMA_FRAME_US: 10000, TDMA_GAP_US: 2 }`
  - `export function schedulerKind(protocol: string): 'bc_frame'|'can_arb'|'periodic'|'tdma'`
  - `export function quantisePeriodMinors(periodMs: number): number`: the nearest power of two ≥ 1 of `periodMs / 12.5` (12.5 → 1, 25 → 2, 50 → 4, 100 → 8, 150 → 8, 200 → 16, 1000 → 64).
  - `export function createBusScheduler(busCfg, messages, { wireUs: (msg) => number }) → BusScheduler`
  - `BusScheduler.collect(t0Sec: number, t1Sec: number) → Array<{ msg, tsSec: number, latencyUs: number }>`, in ascending `tsSec`, half-open window `(t0, t1]`.
  - `BusScheduler.stats() → { kind, frameUs, frameIdx, lastLoadPct, peakLoadPct, overruns, loadHistory: number[], current: Array<{ name, startUs, durUs }> }`
  - `BusScheduler.reset()`
- Engine: `_transmitMessage(msg, spawnVisuals, isGatewayCopy = false, tsSec = this.simTime)`; the log entry `ts` uses `tsSec`.

- [ ] **Step 1: Create `tests/harness.mjs` and `tests/run_all.mjs`.** `harness.mjs` exports `test(name, fn)` and `summary()`, same output style as `core_test.mjs`. `run_all.mjs` imports `core_test.mjs` then every `*_test.mjs` in `tests/` and exits non-zero on any failure.

- [ ] **Step 2: Write the failing tests in `tests/scheduler_test.mjs`**

```js
test('quantisePeriodMinors snaps to 12.5 ms × 2^k', () => {
  assert.deepEqual([12.5, 25, 50, 90, 100, 150, 200, 1000].map(quantisePeriodMinors), [1, 2, 4, 8, 8, 8, 16, 64]);
});
test('bc_frame places each periodic message once per period, phase-balanced', () => {
  const msgs = [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 25 }, { id: 'c', periodMs: 25 }, { id: 'd', periodMs: 100 }];
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, msgs, { wireUs: () => 100 });
  const out = s.collect(0, 0.1); // one major frame
  const count = (id) => out.filter(o => o.msg.id === id).length;
  assert.deepEqual(['a', 'b', 'c', 'd'].map(count), [8, 4, 4, 1]);
  // b and c share a rate but land in different minor frames
  const minorOf = (id) => out.filter(o => o.msg.id === id).map(o => Math.floor(o.tsSec / 0.0125) % 2)[0];
  assert.notEqual(minorOf('b'), minorOf('c'));
});
test('bc_frame transactions inside a minor frame are separated by wireUs + IMG_US', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 12.5 }], { wireUs: () => 100 });
  const [a, b] = s.collect(0, 0.0125);
  assert.equal(Math.round((b.tsSec - a.tsSec) * 1e6), 100 + TIMING.IMG_US);
});
test('can_arb: simultaneous frames go out lowest-ID first and later ones carry queueing latency', () => {
  const msgs = [{ id: 'hi', periodMs: 10, canId: 0x300 }, { id: 'lo', periodMs: 10, canId: 0x100 }];
  const s = createBusScheduler({ id: 'c', protocol: 'CAN11' }, msgs, { wireUs: () => 230 });
  const out = s.collect(0, 0.01);
  assert.deepEqual(out.map(o => o.msg.id), ['lo', 'hi']);
  assert.equal(out[1].latencyUs, 230);
});
test('tdma: AS5643 messages repeat at fixed offsets each 10 ms STOF frame', () => {
  const s = createBusScheduler({ id: 'v', protocol: 'AS5643' }, [{ id: 'm1', periodMs: 10 }, { id: 'm2', periodMs: 10 }], { wireUs: () => 50 });
  const out = s.collect(0, 0.02);
  const offs = out.map(o => Math.round((o.tsSec * 1e6) % TIMING.TDMA_FRAME_US));
  assert.deepEqual(offs.slice(0, 2), offs.slice(2, 4));
});
test('tick size does not change what is sent (Review Focus 1)', () => {
  const mk = () => createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'a', periodMs: 12.5 }, { id: 'b', periodMs: 50 }], { wireUs: () => 120 });
  const big = mk().collect(0, 0.08);
  const s = mk(); const small = [];
  for (let i = 0; i < 80; i++) small.push(...s.collect(i * 0.001, (i + 1) * 0.001));
  assert.deepEqual(small.map(o => [o.msg.id, o.tsSec.toFixed(7)]), big.map(o => [o.msg.id, o.tsSec.toFixed(7)]));
});
test('engine: UH-60 1553 log timestamps sit on the 12.5 ms minor-frame grid plus offsets', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.tick(0.05);
  const e = sim.log.find(f => f.protocol === '1553B');
  const inFrameUs = Math.round((e.ts * 1e6) % TIMING.MINOR_US);
  assert.ok(inFrameUs < TIMING.MINOR_US && inFrameUs >= 0);
  assert.ok(sim.busState.get(e.busId).scheduler.stats().frameIdx > 0);
});
```

- [ ] **Step 3: Run it and confirm it fails.** Run: `node tests/scheduler_test.mjs`. Expected: FAIL, cannot find module `../js/core/bus_scheduler.js`.

- [ ] **Step 4: Implement `bus_scheduler.js`.** `bc_frame` ports `buildFrames` from the old repo (`avsim/webui/typhoon_3d.html:1300`). For each message in descending rate, pick the phase in `[0, perMinors)` that keeps the busiest minor frame lightest. The cycle length is the largest `perMinors`. Inside a minor frame, transactions start at `minorStart + Σ(wireUs + IMG_US)` in placement order. `can_arb` releases due frames per period and serialises them by ascending `canId` (J1939: the 29-bit id from `priority`, `pgn`, `sa`; CAN11: `id11`; the engine supplies `msg.canId` from the built header at load). Each frame starts when the bus is free; `latencyUs = start - due`. `periodic` emits at `k × periodMs`, offset by the message index × 0.017 s mod period, as now. `tdma` assigns each message an offset in config order, `offset += wireUs + TDMA_GAP_US`, repeating every `TDMA_FRAME_US`. Load per frame or window is the busy µs divided by the frame length.

- [ ] **Step 5: Wire it into the engine.** `loadVehicle` builds one scheduler per bus, stored as `busState.get(id).scheduler`, with `wireUs` taken from a dry-run encode of each message at load. `_advanceSim` collects `(simTime - dt, simTime]` from every bus, merges by `tsSec`, and transmits each with its `tsSec`. `stepOneFrame` advances to the next due time across all schedulers. `utilPct` now comes from `scheduler.stats().lastLoadPct`. Remove `this.schedule`. `triggerEventMessage` stays as is for now (Task 2 queues it).

- [ ] **Step 6: Run all the tests.** Run: `node tests/run_all.mjs`. Expected: the 18 existing tests and the 7 new ones pass.

- [ ] **Step 7: Commit** `feat(sim): per-bus schedulers with exact frame timing`.

### Task 2: Aperiodic queue, overruns and the timing API

**Files:**
- Modify: `js/core/bus_scheduler.js`, `js/core/sim_engine.js`
- Test: `tests/scheduler_test.mjs` (append)

**Interfaces:**
- Consumes: `BusScheduler` from Task 1.
- Produces:
  - `BusScheduler.enqueue(msg, { policy: 'spare'|'immediate', count = 1 })`. `spare` fits each copy only where the minor frame still has room (`mfUs + wireUs + IMG_US ≤ MINOR_US`). `immediate` appends at the head of the next minor frame regardless.
  - On a `bc_frame` overrun (`used > MINOR_US`), `stats().overruns++`, the next minor frame starts `used - MINOR_US` µs late, and the engine pushes a system log entry: `FRAME OVERRUN: minor frame ${n % 8} of major frame ${Math.floor(n / 8)} needed ${used} µs, but a minor frame is only 12,500 µs.`
  - `sim.queueAperiodic(busId: string, msgId: string, opts) → boolean`
  - `sim.getBusTiming(busId: string) → scheduler.stats() & { spareQueued: number }`, or `null` for an unknown bus.
  - `triggerEventMessage` now calls `queueAperiodic(msg.bus, msg.id, { policy: 'spare' })`.

- [ ] **Step 1: Append the failing tests**

```js
test('spare-time aperiodic burst spreads over frames without overrun', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 300 });
  s.enqueue({ id: 'dump' }, { policy: 'spare', count: 60 });
  s.collect(0, 0.2);
  assert.equal(s.stats().overruns, 0);
  assert.ok(s.stats().peakLoadPct > 80);
});
test('immediate burst overruns the minor frame and delays the next one', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 700 });
  s.enqueue({ id: 'dump' }, { policy: 'immediate', count: 20 });
  const out = s.collect(0, 0.05);
  assert.ok(s.stats().overruns >= 1);
  const p = out.filter(o => o.msg.id === 'p').map(o => o.tsSec);
  assert.ok(p[1] - p[0] > 0.0125);
});
test('sustained overload keeps advancing and counting (Review Focus 4)', () => {
  const s = createBusScheduler({ id: 'x', protocol: '1553B' }, [{ id: 'p', periodMs: 12.5 }], { wireUs: () => 900 });
  for (let i = 0; i < 40; i++) { s.enqueue({ id: 'd' }, { policy: 'immediate', count: 15 }); s.collect(i * 0.0125, (i + 1) * 0.0125); }
  assert.ok(s.stats().overruns >= 30);
  assert.ok(s.stats().frameIdx >= 30);
});
test('bus with every source off reports 0% load and no NaN (Review Focus 3)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const bus = sim.config.buses.find(b => b.protocol === 'ARINC429');
  for (const n of sim.config.nodes) sim.toggleFault(`power_off:${n.id}`, true);
  for (let i = 0; i < 10; i++) sim.tick(0.05);
  const t = sim.getBusTiming(bus.id);
  assert.equal(t.lastLoadPct, 0); assert.ok(!Number.isNaN(t.peakLoadPct));
});
test('switching vehicle resets schedulers, queues and faults (Review Focus 2)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const b = sim.config.buses[0].id;
  sim.queueAperiodic(b, sim.config.messages.find(m => m.bus === b).id, { policy: 'immediate', count: 50 });
  sim.toggleFault('cut_1553_a', true);
  sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.equal(sim.activeFaults.size, 0);
  for (const id of sim.busState.keys()) { const t = sim.getBusTiming(id); assert.equal(t.overruns, 0); assert.equal(t.spareQueued, 0); }
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/scheduler_test.mjs`. Expected: FAIL, `enqueue is not a function`.

- [ ] **Step 3: Implement `enqueue`, overrun accounting, `queueAperiodic`, `getBusTiming`,** and the `triggerEventMessage` change. Messages from powered-off, shed or isolated sources are dropped before they count toward load.

- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(sim): aperiodic queue, frame overruns and bus timing API`.

### Task 3: 1553 transfer types, status bits and CAN error frames

**Files:**
- Modify: `js/core/bus_protocols.js` (`encode1553`; add exports), `js/core/sim_engine.js` (`_transmitMessage` 1553/1760/3910 branch; CAN error branch), `js/core/bus_scheduler.js` (transfer-aware `wireUs`)
- Test: `tests/protocols_test.mjs` (new)

**Interfaces:**
- Produces, in `bus_protocols.js`:
  - `encode1553({ ..., xfer = null, mc = null, rt2 = null, sa2 = null, noResponse = false })`. `xfer` is one of `'BC_RT'|'RT_BC'|'RT_RT'|'MODE'|'BCAST'`; when null it is derived from `tr` (0 → `BC_RT`, 1 → `RT_BC`). The return value adds `xfer`, `modeCode`, `modeName`, `cmdWord2`, `status` (decoded), `noResponse` and `gaps: [{ afterWord, us, label }]`.
  - `wireUs` per transfer type: `BC_RT = 20 + 20·wc + 8 + 20`, `RT_BC = 20 + 8 + 20 + 20·wc`, `RT_RT = 40 + 8 + 20 + 20·wc + 8 + 20`, `MODE = 20 + 8 + 20 (+20 if mc ≥ 16)`, `BCAST = 20 + 20·wc` (no status), no response = words sent `+ 14`. The existing 4-word test value of 88 µs stays (`RT_BC`, wc 2: `20 + 8 + 20 + 40 = 88`).
  - `export const MODE_CODES`: `{ 0: 'Dynamic bus control', 1: 'Synchronise', 2: 'Transmit status word', 3: 'Initiate self-test', 4: 'Transmitter shutdown', 5: 'Override transmitter shutdown', 6: 'Inhibit terminal flag', 7: 'Override inhibit terminal flag', 8: 'Reset remote terminal', 16: 'Transmit vector word', 17: 'Synchronise (with data word)', 18: 'Transmit last command', 19: 'Transmit BIT word', 20: 'Selected transmitter shutdown', 21: 'Override selected transmitter shutdown' }`
  - `export function decode1553Status(sts16) → { rt, messageError, instrumentation, serviceRequest, broadcastReceived, busy, subsystemFlag, dynamicBusControl, terminalFlag }` (bits 0x400, 0x200, 0x100, 0x10, 0x8, 0x4, 0x2, 0x1).
  - `export function encodeCanErrorFrame({ errorType: 'BIT'|'STUFF'|'CRC'|'FORM'|'ACK', passive: boolean }) → { protocol: 'CAN_ERR', errorType, passive, wireBits: number[], flagBits: 6, delimiterBits: 8, wireUs, headerLabel }`. Active flag = 6 dominant (0) bits, passive = 6 recessive (1), then 8 recessive delimiter bits.
- Engine: a message may set `xfer`, `mc`, `rt2`, `sa2` in its `build()` result. A CAN frame corrupted by a fault produces a second log entry, `{ protocol: bs.protocol, isCanError: true, decoded: encodeCanErrorFrame(...) }`, with `errorType: 'CRC'` for the terminator and noise faults and `'BIT'` for the CAN-H short.

- [ ] **Step 1: Write the failing tests in `tests/protocols_test.mjs`**

```js
test('1553 RT→RT has two commands, two status words and correct time', () => {
  const f = encode1553({ xfer: 'RT_RT', rt: 4, sa: 2, rt2: 7, sa2: 3, dataWords: [1, 2, 3] });
  assert.equal(f.words.filter(w => w.type === 'CMD').length, 2);
  assert.equal(f.words.filter(w => w.type === 'STS').length, 2);
  assert.equal(f.wireUs, 40 + 8 + 20 + 60 + 8 + 20);
});
test('1553 broadcast mode code 17 sync carries a data word and no status', () => {
  const f = encode1553({ xfer: 'BCAST', rt: 31, mc: 17, dataWords: [0x0042] });
  assert.equal(f.modeName, 'Synchronise (with data word)');
  assert.equal(f.words.some(w => w.type === 'STS'), false);
});
test('decode1553Status reads every flag', () => {
  const s = decode1553Status((5 << 11) | 0x400 | 0x100 | 0x8 | 0x1);
  assert.deepEqual([s.rt, s.messageError, s.serviceRequest, s.busy, s.terminalFlag, s.subsystemFlag], [5, true, true, true, true, false]);
});
test('1553 no-response ends with the 14 µs timeout and is not ok', () => {
  const f = encode1553({ xfer: 'RT_BC', rt: 3, sa: 1, dataWords: [1], noResponse: true });
  assert.equal(f.ok, false); assert.equal(f.noResponse, true); assert.equal(f.wireUs, 20 + 14);
});
test('CAN error frames: active flag is dominant, passive is recessive', () => {
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: false }).wireBits.slice(0, 6), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(encodeCanErrorFrame({ errorType: 'CRC', passive: true }).wireBits.slice(0, 6), [1, 1, 1, 1, 1, 1]);
});
test('CAN-H short logs CAN error frames alongside the corrupted frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('hmmwv'));
  sim.toggleFault('can_short', true); for (let i = 0; i < 20; i++) sim.tick(0.05);
  assert.ok(sim.log.some(e => e.isCanError && e.decoded.errorType === 'BIT'));
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/protocols_test.mjs`. Expected: FAIL, `decode1553Status is not exported`.

- [ ] **Step 3: Implement the protocol changes,** then the engine changes. The scheduler's `wireUs` comes from the dry-run encode, so the transfer type changes bus time with no scheduler edit.

- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs`. Expected: PASS, including the existing 1553 test (88 µs).

- [ ] **Step 5: Commit** `feat(protocols): 1553 RT-RT, mode codes, broadcast, status bits; CAN error frames`.

### Task 4: Wire trace for scope and logic analyser

**Files:**
- Create: `js/core/wire_trace.js`, `tests/wire_trace_test.mjs`

**Interfaces:**
- Consumes: log entries (`frame.decoded`) from Tasks 1–3.
- Produces: `export function frameToTrace(frame) → { kind: 'bits'|'envelope', durationUs: number, unit: 'V', samples: Array<{ tUs: number, v: number }>, fields: Array<{ startUs, endUs, lane: string, label: string, value: string, error?: boolean }> }`.
  - 1553B / 1760E / STANAG 3910 LS: Manchester II at 1 µs per bit, ±1 V nominal. Each word is a 3 µs sync (command/status: high 1.5 then low 1.5; data: low then high), then 16 data bits and a parity bit, with gaps from `decoded.gaps`. Lanes: `word` (CMD/DATA/STS), `field` (RT, T/R, SA/MC, WC, status flags), `gap`. STANAG 3910 adds an `optical` lane field for the HS burst of length `(hsWordCount · 16 + 120) / 20` µs.
  - ARINC 429: bipolar RZ. Each bit is high (+10 V) or low (-10 V) for half the bit time, then null (0 V). Bit time is `1000 / speedKbps` µs. Lanes: `label` (bits 1–8, shown in octal), `sdi`, `data`, `ssm`, `parity`.
  - J1939 / CAN11: differential (CAN-H − CAN-L) 2 V dominant, 0 V recessive, from `decoded.wireBits` at `1e6 / bitrate` µs per bit. Lanes: `field` (SOF, ID, RTR/IDE, DLC, data, CRC, ACK, EOF) and `stuff` (one span per stuff bit). CAN error frames: a `flag` and a `delimiter` field.
  - AS5643, FC, GBE, ARINC 818: `kind: 'envelope'`. Samples only mark activity; fields are header, payload and CRC/FCS spans in proportion to their byte counts over `wireUs`.
  - A corrupted bit or word sets `error: true` on its field.

- [ ] **Step 1: Write the failing tests**

```js
test('1553 trace: command word starts with a 3 µs high-then-low sync and spans 20 µs', () => {
  const t = frameToTrace({ protocol: '1553B', decoded: encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [0x1234] }) });
  const cmd = t.fields.find(f => f.lane === 'word' && f.label === 'CMD');
  assert.equal(cmd.endUs - cmd.startUs, 20);
  assert.ok(t.samples.find(s => s.tUs >= 0.2 && s.tUs < 1.4).v > 0);
  assert.ok(t.samples.find(s => s.tUs >= 1.6 && s.tUs < 2.9).v < 0);
  assert.equal(Math.round(t.durationUs), 88);
});
test('1553 trace marks the flipped word as error', () => {
  const d = encode1553({ rt: 4, tr: 1, sa: 2, dataWords: [1, 2], corruptWordIdx: 2, corruptBitIdx: 3 });
  assert.ok(frameToTrace({ protocol: '1553B', decoded: d }).fields.some(f => f.lane === 'word' && f.error));
});
test('ARINC 429 trace returns to null between bits and labels the octal label', () => {
  const t = frameToTrace({ protocol: 'ARINC429', decoded: encodeArinc429({ labelOctal: 0o203, bnrValue: 1850, ssm: 3 }) });
  assert.ok(t.samples.some(s => s.v === 0));
  assert.equal(t.fields.find(f => f.lane === 'label').value, '203');
});
test('CAN trace has one stuff span per stuff bit and ends with EOF', () => {
  const d = encodeCan11({ id11: 0x120, dataBytes: [0x1C, 0xE8, 0xD6, 0x36, 0x02, 0x10, 0x00, 0x5A] });
  const t = frameToTrace({ protocol: 'CAN11', decoded: d });
  assert.equal(t.fields.filter(f => f.lane === 'stuff').length, d.stuffCount);
  assert.equal(t.fields.filter(f => f.lane === 'field').at(-1).label, 'EOF');
});
test('envelope protocols (AS5643, FC, GBE, 818) produce header/payload/CRC spans', () => {
  for (const d of [encodeAs5643({}), encodeFibreChannel({}), encodeVictoryGbE({}), encodeArinc818({})]) {
    const t = frameToTrace({ protocol: d.protocol, decoded: d });
    assert.equal(t.kind, 'envelope');
    assert.deepEqual(t.fields.map(f => f.label).filter(l => ['header', 'payload', 'crc'].includes(l)), ['header', 'payload', 'crc']);
  }
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/wire_trace_test.mjs`. Expected: FAIL, module not found.

- [ ] **Step 3: Implement `frameToTrace`.** Read the bit order and field positions from the existing decoder layouts (`js/ui/decoder_view.js:170-230`), so the scope and decoder agree.

- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs`. Expected: PASS.

- [ ] **Step 5: Commit** `feat(trace): bit-level wire traces for scope and logic analyser`.

### Task 5: Wire tab: load meters, frame timeline, scope and logic analyser

**Files:**
- Modify: `js/ui/wire_scope.js`, `js/ui/app.js` (`renderBusLog` adds a Scope button; `renderWire`), `index.html` (Wire pane: a timeline canvas, a scope canvas with zoom ±, a logic-analyser canvas; CSS)
- Test: `tests/ui_smoke.mjs` (extend)

**Interfaces:**
- Consumes: `sim.getBusTiming(busId)` (Task 2), `frameToTrace(frame)` (Task 4), `sim.selectedFrame`.
- Produces: `renderWireAndTiming(busListEl, timelineCanvas, scopeCanvas, logicCanvas, powerEl, sim, selectedBusId, onSelectBus, onSelectFrame)` replaces the old signature. Each bus row shows a load bar (last and peak), `OVR n` when there are overruns, and `+n` spare-queued. The timeline draws the current frame's transactions as boxes at true µs scale, with 1.25 ms/div for `bc_frame`. Clicking a box selects that frame. The scope plots `trace.samples`, the logic analyser draws one row per lane with field spans and values, and error fields are red. With no frame selected, the scope draws the latest frame of the selected bus.

- [ ] **Step 1: Extend the UI smoke test.** It opens `?vehicle=typhoon`, clicks the first Bus Log row's `button[data-scope]`, and asserts the Wire tab is active and `#logicCanvas` is non-blank (a sampled pixel differs from the background). It does the same for `?vehicle=ranger` (CAN), screenshots `qa_scope_1553.png` and `qa_scope_can.png`, and still reports 0 page errors.
- [ ] **Step 2: Run it and confirm it fails.** Run: `node tests/ui_smoke.mjs /tmp/qa`. Expected: FAIL, `button[data-scope]` not found.
- [ ] **Step 3: Implement the Wire tab changes and the Scope button.** The Scope button sets `sim.selectedFrame` and opens the Wire tab.
- [ ] **Step 4: Run the smoke and unit tests.** Run: `node tests/ui_smoke.mjs /tmp/qa && node tests/run_all.mjs`. Expected: PASS. Look at both screenshots to confirm the waveform and lanes are legible.
- [ ] **Step 5: Commit** `feat(ui): bus load meters, frame timeline, scope and logic analyser`.

### Task 6: Decoder additions

**Files:**
- Modify: `js/ui/decoder_view.js`
- Test: `tests/ui_smoke.mjs` (extend)

**Interfaces:**
- Consumes: the `encode1553` return fields and `encodeCanErrorFrame` from Task 3.
- Produces: for 1553-family frames, the decoder shows the transfer type and the mode code number and name when present. It shows both command words for RT→RT, and a status-bit table from `decoded.status` (each flag named, set flags highlighted). Broadcast shows "no status word (broadcast)", and no-response shows "no status within 14 µs: RT did not respond". CAN error frames show the flag (active or passive), the delimiter and the error type, plus one line on why it happened.

- [ ] **Step 1: Extend the smoke test.** On `?vehicle=uh60`, select a log row whose `headerLabel` contains `MC17` (added in Task 11; until then, inject one with `sim.queueAperiodic` through a test hook `window.__vbe = { sim }` exposed in `app.js`) and assert `#decoderBox` contains `Synchronise (with data word)`. On `?vehicle=hmmwv` with `can_short`, decode an error-frame row and assert it contains `Error flag`.
- [ ] **Step 2: Run it and confirm it fails.** Run: `node tests/ui_smoke.mjs /tmp/qa`. Expected: FAIL on the missing text.
- [ ] **Step 3: Implement it.**
- [ ] **Step 4: Run the tests.** Run: `node tests/ui_smoke.mjs /tmp/qa`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): decoder shows mode codes, RT-RT, status bits, no-response and CAN error frames`.

### Task 7: Parametrised fault toolkit

**Files:**
- Create: `js/core/fault_catalog.js`, `tests/faults_test.mjs`
- Modify: `js/core/sim_engine.js` (`toggleFault`, `_recomputeFaultEffects`, `_transmitMessage`, `config.faults` merge in `loadVehicle`), `js/ui/app.js` (`renderFaults` groups by `group`)

**Interfaces:**
- Produces:
  - `export function buildFaultCatalog(config) → Array<{ id, label, cat, group, effect }>`. Pack faults come first, unchanged, under group `'Vehicle'`. Then generated faults, only where the protocol allows:
    - per 1553-family bus: `cut_a:<busId>`, `cut_b:<busId>`, `term:<busId>` (missing terminator: 1 in 4 transactions on the active channel gets a parity error), `noise:<busId>` (1 in 10 transactions gets a bit error), `bc_fail:<busId>`
    - per CAN bus: `can_short:<busId>`, `can_term:<busId>`, `noise:<busId>`
    - per ARINC 429 bus: `noise:<busId>` (parity errors)
    - per node with an `rt` on a 1553-family bus: `no_resp:<nodeId>`
    - per node: `stub:<nodeId>` (its stub is open on both channels, so only that LRU drops out)
    - per gateway node (any `gatewayForward.viaNode`): `gateway_fail:<nodeId>`
  - Bus config option `backupBc: nodeId`. On `bc_fail`, the bus is silent for `3` minor frames, and the system log says `BC FAILED: <bus> silent`. Then, if `backupBc` is set and powered, the backup takes over (`busState.activeBc = backupBc`, log `BACKUP BC <node> TOOK CONTROL after 3 missed minor frames`) and the schedule resumes. Otherwise the bus stays silent.
  - `no_resp:<nodeId>`: transactions to or from that RT are encoded with `noResponse: true`. The BC retries once on the other channel, logging `RETRY on Bus B`, then marks the message failed. Signals from that RT go STALE.
  - `toggleFault(id)` returns `false`, and changes nothing, when the id names a bus or node absent from the current config.
  - Legacy ids map onto the new handling: `cut_1553_a` → `cut_a:` on every 1553B bus, `cut_efabus_a` → `cut_a:` on every STANAG3910 bus, `can_short` → every CAN bus, and so on. This keeps existing scenarios working, and fixes today's first-bus-only `_findBusByProtocol` behaviour.

- [ ] **Step 1: Write the failing tests**

```js
test('catalog generates per-bus and per-node faults only where the protocol allows', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const ids = sim.config.faults.map(f => f.id);
  const b1553 = sim.config.buses.find(b => b.protocol === '1553B').id;
  const b429 = sim.config.buses.find(b => b.protocol === 'ARINC429').id;
  assert.ok(ids.includes(`cut_a:${b1553}`) && ids.includes(`bc_fail:${b1553}`));
  assert.ok(ids.includes(`noise:${b429}`) && !ids.includes(`cut_a:${b429}`));
});
test('BC failure: bus silent, then backup BC takes over after 3 minor frames', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('typhoon'), 'tranche3a');
  const bus = sim.config.buses.find(b => b.backupBc);
  sim.toggleFault(`bc_fail:${bus.id}`, true);
  sim.tick(0.02);
  assert.ok(sim.log.some(e => e.isSystem && /BC FAILED/.test(e.summary)));
  for (let i = 0; i < 4; i++) sim.tick(0.02);
  assert.equal(sim.busState.get(bus.id).activeBc, bus.backupBc);
  assert.ok(sim.log.some(e => e.isSystem && /BACKUP BC/.test(e.summary)));
});
test('RT no-response: retry on Bus B logged, its signals go STALE', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const rt = sim.config.nodes.find(n => n.rt !== undefined && !n.isController && n.primaryBus && sim.config.buses.find(b => b.id === n.primaryBus).protocol === '1553B');
  sim.toggleFault(`no_resp:${rt.id}`, true);
  for (let i = 0; i < 40; i++) sim.tick(0.05);
  assert.ok(sim.log.some(e => e.isSystem && /RETRY on Bus B/.test(e.summary)));
  assert.ok(sim.log.some(e => e.decoded?.noResponse));
});
test('stub open drops one LRU while the rest of the bus keeps running', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const rt = sim.config.nodes.find(n => n.rt !== undefined && !n.isController);
  sim.toggleFault(`stub:${rt.id}`, true);
  const before = sim.busState.get(rt.primaryBus).txCount;
  for (let i = 0; i < 20; i++) sim.tick(0.05);
  assert.ok(sim.busState.get(rt.primaryBus).txCount > before);
  assert.ok(!sim.log.slice(0, 50).some(e => e.ok && e.src === rt.id));
});
test('fault for a bus or node this variant lacks is a no-op (Review Focus 5)', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  assert.equal(sim.toggleFault('cut_a:no_such_bus', true), false);
  assert.equal(sim.toggleFault('no_resp:no_such_node', true), false);
  assert.equal(sim.activeFaults.size, 0);
});
test('gateway_fail stops forwarded copies but not the source bus', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('ranger'));
  const gw = sim.config.messages.find(m => m.gatewayForward).gatewayForward.viaNode;
  sim.toggleFault(`gateway_fail:${gw}`, true);
  const mark = sim.frameSeq; for (let i = 0; i < 20; i++) sim.tick(0.05);
  const fresh = sim.log.filter(e => e.seq > mark && !e.isSystem);
  assert.ok(fresh.some(e => !e.isGateway && e.ok)); assert.ok(!fresh.some(e => e.isGateway));
});
test('legacy cut_1553_a affects every 1553B bus, not just the first', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('abrams'));
  sim.toggleFault('cut_1553_a', true);
  for (const bs of sim.busState.values()) if (bs.protocol === '1553B') assert.equal(bs.channelAOk, false);
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/faults_test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement the catalog and engine effects.** Add `backupBc` to the Typhoon `b1553_fcs` bus (backup: `ac`) and to the UH-60 primary 1553B bus (backup: the second mission computer if the pack has one, otherwise the AFCS node). The Faults pane renders the groups as collapsible sections: Vehicle, then one section per bus, then Nodes.
- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs && node tests/ui_smoke.mjs /tmp/qa`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(faults): per-bus/per-node fault toolkit with BC takeover, no-response, stub, terminator and noise`.

### Task 8: Warning panel and multi-page bus-fed displays

**Files:**
- Create: `js/core/warnings.js`, `tests/warnings_test.mjs`
- Modify: `js/ui/display_canvas.js`, `js/ui/app.js`, `index.html` (page buttons under the MFD; a warning panel card)

**Interfaces:**
- Produces:
  - `export function computeWarnings(sim) → Array<{ level: 'WARNING'|'CAUTION'|'ADVISORY', text: string, source: string }>`, sorted WARNING first. Rules:
    - a signal listed in `pack.criticalSignals` (default `['attitude', 'rpm', 'torque', 'speed']`) that is STALE or MISSING → WARNING `<label> DATA LOST`
    - any other STALE signal → CAUTION `<label> STALE`
    - a bus in BUS-OFF, dual channel loss or a split loop → WARNING `<bus> FAILED`
    - failover active → CAUTION `<bus> ON BACKUP`
    - BC takeover → CAUTION `<bus> BACKUP BC`
    - overruns grew in the last second → ADVISORY `<bus> FRAME OVERRUN`
    - load shedding → CAUTION `LOAD SHED`
  - `renderCrewDisplay(canvas, tableEl, sim, page)`, where `page` comes from `displayPages(domain)`:
    - air: `['FLT', 'ENG', 'FUEL', 'NAV', 'SMS', 'BUS']`
    - ground: `['DRIVE', 'ENG', 'WPN', 'NAV', 'PWR', 'BUS']`
    - civil: `['CLUSTER', 'ENG', 'BUS']`

    Each page draws only received signals, with their age. The BUS page lists each bus's state and load as reported by the scheduler and the bus controller.
  - `export function displayPages(domain: 'air'|'ground'|'civil') → string[]`

- [ ] **Step 1: Write the failing tests**

```js
test('no warnings on a healthy UH-60', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m'); for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.deepEqual(computeWarnings(sim).filter(w => w.level !== 'ADVISORY'), []);
});
test('single Bus A cut is a CAUTION, dual cut adds WARNINGs for lost critical data', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  sim.toggleFault('cut_1553_a', true); for (let i = 0; i < 10; i++) sim.tick(0.05);
  assert.ok(computeWarnings(sim).some(w => w.level === 'CAUTION' && /ON BACKUP/.test(w.text)));
  sim.toggleFault('cut_1553_b', true); for (let i = 0; i < 40; i++) sim.tick(0.05);
  const w = computeWarnings(sim);
  assert.ok(w.some(x => x.level === 'WARNING' && /DATA LOST/.test(x.text)));
  assert.equal(w[0].level, 'WARNING');
});
test('displayPages per domain', () => {
  assert.deepEqual(displayPages('civil'), ['CLUSTER', 'ENG', 'BUS']);
  assert.equal(displayPages('air').at(-1), 'BUS');
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/warnings_test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `warnings.js`, the pages and the panel.** The panel shows WARNING in red, CAUTION in amber and ADVISORY in cyan, with each item's `source` bus or signal on hover.
- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs && node tests/ui_smoke.mjs /tmp/qa`. Expected: PASS. The smoke test clicks every page button on the UH-60 with 0 errors.
- [ ] **Step 5: Commit** `feat(display): multi-page bus-fed MFD and caution/warning panel`.

### Task 9: Stick / drive pad control

**Files:**
- Modify: `js/ui/app.js` (`renderControls`), `index.html` (pad CSS)
- Test: `tests/ui_smoke.mjs` (extend)

**Interfaces:**
- Produces: a 2-D pad at the top of the Controls tab. Air: x → `roll` (−30…30), y → `pitch` (−15…15). Ground and civil: x → `steer` (−35…35), y → `throttle` (0…100). It is draggable with pointer and keyboard (arrow keys step 2 units; Space recentres the air pad). The existing sliders stay and update while the pad moves.

- [ ] **Step 1: Extend the smoke test.** On `?vehicle=uh60`, drag `#stickPad` to its top-right corner, then assert `window.__vbe.sim.plant.roll > 20` and `pitch > 10`, and that the Display tab's FLT page attitude value changes within 1 s.
- [ ] **Step 2: Run it and confirm it fails.** Expected: FAIL, `#stickPad` not found.
- [ ] **Step 3: Implement the pad.**
- [ ] **Step 4: Run the tests.** Run: `node tests/ui_smoke.mjs /tmp/qa`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(controls): stick and drive pad feeding the buses`.

### Task 10: Scenario player upgrade and headless runner

**Files:**
- Create: `js/core/scenario_runner.js`, `tests/scenario_runner_test.mjs`
- Modify: `js/ui/app.js` (`applyScenarioStep`, `stopScenario`, the Next button), `js/scene/viewport.js` (`focus`), `index.html` (banner: a "waiting for…" line and an evidence hint)

**Interfaces:**
- Step schema (all fields optional except `title` and `text`): `{ title, text, tab, action(sim, app), focus: { nodes?: string[], buses?: string[] }, camera: 'iso'|'top'|'side'|'front', select: { busId?, msgId?, errorsOnly?: boolean }, scope: boolean, waitFor(sim) → boolean, waitText: string, expect(sim) → boolean, evidence: string }`
  - `select` picks the newest matching log frame into `sim.selectedFrame`, and `scope: true` then opens it on the Wire tab.
  - `waitFor` disables Next and shows `waitText` until it returns true, polled every UI tick.
  - `evidence` is the one-line "look at…" pointer, shown in bold under the text.
  - `expect` is only used by tests.
- `export function runScenarioHeadless(sim, scenario, { maxSimSec = 5, dt = 0.02 }) → Array<{ step: number, title, waited: boolean, waitedSec: number, expectOk: boolean|null }>`. For each step it calls `action(sim, stubApp)`, then ticks until `waitFor` is true or `maxSimSec` passes, then runs `expect`.
- `viewport.focus({ nodes, buses } | null)`: unfocused node boxes drop to 0.15 opacity and unfocused bus groups to 0.1; `null` restores both.
- Every existing scenario keeps working unchanged (all the new fields are optional).

- [ ] **Step 1: Write the failing tests**

```js
test('every scenario of every pack runs headless: waits resolve and expects hold', () => {
  for (const pack of listVehiclePacks()) for (const v of pack.variants) {
    const sim = new BusSimEngine(); sim.loadVehicle(pack, v.id);
    for (const sc of sim.config.scenarios) {
      for (const r of runScenarioHeadless(sim, sc)) {
        assert.notEqual(r.expectOk, false, `${pack.id}/${v.id}/${sc.id} step ${r.step} "${r.title}" expect failed`);
        assert.ok(!r.waited || r.waitedSec < 5, `${sc.id} step ${r.step} never satisfied waitFor`);
      }
    }
  }
});
test('waitFor blocks until the condition holds', () => {
  const sim = new BusSimEngine(); sim.loadVehicle(getVehiclePack('uh60'), 'uh60m');
  const sc = { id: 't', steps: [{ title: 'cut', text: '', action: (s) => s.toggleFault('cut_1553_a', true), waitFor: (s) => s.log.some(e => e.isFailover) }] };
  const [r] = runScenarioHeadless(sim, sc);
  assert.equal(r.waited, true); assert.ok(r.waitedSec > 0);
});
```

- [ ] **Step 2: Run them and confirm they fail.** Run: `node tests/scenario_runner_test.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement the runner, the player fields and `viewport.focus`.** `stopScenario` clears focus.
- [ ] **Step 4: Run all the tests.** Run: `node tests/run_all.mjs && node tests/ui_smoke.mjs /tmp/qa`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(scenarios): focus, camera, frame selection, waits and a headless runner`.

### Task 11: Prove it on the Typhoon and Black Hawk, then release

**Files:**
- Modify: `js/vehicles/companion_packs.js` (Typhoon), `js/vehicles/air_packs.js` (UH-60), `tests/ui_smoke.mjs`, `CHANGELOG.md`, `VERSION` (`2.3.0`), `tests/core_test.mjs` (version string), `README.md` (an instruments section)

**Interfaces:**
- Consumes: everything above.
- Produces, for each of the two vehicles:
  - Real transfer types on existing messages: sensor reads `RT_BC`, commands `BC_RT`, and at least one `RT_RT` (Typhoon: FCS → EJ200 DECU thrust demand, as in the old repo; UH-60: AFCS → FADEC).
  - A `BCAST` mode code 17 sync message at 10 Hz on every 1553-family bus.
  - A `maintDump` aperiodic message (32 words), used by the overrun scenario.
  - `backupBc` (Task 7).
  - `criticalSignals`.
  - The 1553 rates follow the old repo's 80 Hz minor / 10 Hz major frame.
- Four new scenarios per vehicle, each step naming its evidence, with `expect` on the fault and timing steps:
  1. *How the buses fit together*: tour with `focus` per bus, one RT→RT shown on the scope.
  2. *Bus loading and frame overruns*: the dump in spare time (no overrun, load meter peaks), then immediate (`waitFor` overrun; the timeline shows the late frame).
  3. *Bus controller failure and backup takeover*: `bc_fail`, the silent frames on the timeline, the BACKUP BC log line, a WARNING then a CAUTION on the panel.
  4. *An RT stops answering*: `no_resp`, the 14 µs timeout on the scope, the retry on Bus B, the STALE value and its age.

- [ ] **Step 1: Write the failing test.** In `tests/scenario_runner_test.mjs`, assert the Typhoon and UH-60 each have at least 5 scenarios, and that each new scenario's `expect` steps pass headless (already covered by Task 10's all-scenarios test once the data exists). Assert `count >= 5` per vehicle.
- [ ] **Step 2: Run it and confirm it fails.** Run: `node tests/scenario_runner_test.mjs`. Expected: FAIL, the Typhoon has 1 scenario.
- [ ] **Step 3: Add the pack data and the scenarios.** Port the narration style and facts from the old repo's `SCEN.tour`, `SCEN.frames`, `SCEN.failover` and `SCEN.babble` (`avsim/webui/typhoon_3d.html:2366+`), keeping its "illustrative" caveats.
- [ ] **Step 4: Run everything and refresh the QA images.** Run: `node tests/run_all.mjs && node tests/ui_smoke.mjs docs/images`. Expected: PASS with 0 page errors. Add screenshots of each new scenario's key step (`qa_typhoon_overrun.png`, `qa_uh60_bc_takeover.png`) and check them by eye. Commit only the screenshots that changed on purpose.
- [ ] **Step 5: Bump to 2.3.0, update `CHANGELOG.md` and the README, commit, tag `v2.3.0`, and push `main` with tags.**
