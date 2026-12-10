// Per-bus schedulers with exact (µs) message timing. Pure module: no engine or DOM access.
// Times are illustrative. Frame 0 of every bus starts at t = 0 and collect() windows are [t0, t1), so
// consecutive windows partition time exactly (a transaction at t0 belongs to the window starting at t0).
//   bc_frame: 1553-family Bus Controller minor/major frame table (ported from the standalone sim's buildFrames)
//   can_arb:  CAN / J1939 priority arbitration, lowest identifier wins when frames are due together
//   tdma:     AS5643 fixed offsets inside a 10 ms STOF frame
//   periodic: everything else, one message every periodMs

export const TIMING = {
  MINOR_US: 12500, MINORS: 8, IMG_US: 10, RESP_US: 8, WORD_US: 20, NO_RESP_US: 14,
  TDMA_FRAME_US: 10000, TDMA_GAP_US: 2,
};

const WINDOW_US = 10000;     // load-measurement window for can_arb and periodic buses
const HISTORY_LEN = 16;
const DEFAULT_PERIOD_MS = 100;

export function schedulerKind(protocol) {
  switch (protocol) {
    case '1553B': case '1760E': case 'STANAG3910': return 'bc_frame';
    case 'J1939': case 'CAN11': return 'can_arb';
    case 'AS5643': return 'tdma';
    default: return 'periodic';
  }
}

// nearest power-of-two number of minor frames (linear distance, ties go to the shorter period)
export function quantisePeriodMinors(periodMs) {
  const x = periodMs / (TIMING.MINOR_US / 1000);
  let lo = 1;
  while (lo * 2 <= x) lo *= 2;
  return x - lo <= lo * 2 - x ? lo : lo * 2;
}

const periodOf = (m) => m.periodMs || DEFAULT_PERIOD_MS;

class BusScheduler {
  constructor(busCfg, messages, wireUs, canSend = null) {
    this.wireFn = wireUs;
    this.canSend = canSend || (() => true);
    this.kind = schedulerKind(busCfg.protocol);
    this.busId = busCfg.id;
    this.messages = messages;
    this.wire = messages.map((m) => Math.max(0, wireUs(m)));
    this.frameUs = this.kind === 'bc_frame' ? TIMING.MINOR_US : this.kind === 'tdma' ? TIMING.TDMA_FRAME_US : WINDOW_US;
    if (this.kind === 'bc_frame') this._planBc();
    if (this.kind === 'tdma') this._planTdma();
    this.reset();
  }

  reset() {
    this.pending = [];       // built but not yet collected, ascending startUs
    this.builtTo = 0;        // grid time (µs) up to which units have been generated
    this.nextUnit = 0;       // bc_frame minor / tdma frame counter
    this.rel = this.messages.map((m, i) => this._firstRelease(m, i));  // can_arb / periodic release times
    this.queue = [];         // can_arb frames released and waiting for the bus
    this.busFree = 0;
    this.busy = new Map();   // frame index -> { usedUs, txs }
    this.closed = 0;         // frames already closed into the stats
    this.collectedUs = 0;    // end of the last collected window: frames starting at or before it count as started
    this.nextStartUs = 0;    // bc_frame: actual start of the next minor frame (carries overrun lateness)
    this.bcRecs = [];        // bc_frame: built, not yet closed minor frames
    this.burstSeq = 0;
    this.immQ = []; this.spareQ = [];   // aperiodic queues: { msg, wire, afterUs }
    this.events = [];        // pending notifications for the engine (frame overruns)
    this.lastLoadPct = 0; this.peakLoadPct = 0; this.overruns = 0;
    this.lastOverrun = null;
    this.loadHistory = []; this.current = [];
  }

  _firstRelease(m, i) {
    const p = periodOf(m) * 1000;
    if (m.isEvent) return Infinity;   // event messages only go out when enqueued
    return this.kind === 'periodic' ? (i * 17000) % p : 0;
  }

  // ---- planning ---------------------------------------------------------------
  _planBc() {
    const { IMG_US } = TIMING;
    const per = this.messages.map((m) => m.isEvent ? 0 : quantisePeriodMinors(periodOf(m)));
    const cycle = Math.max(1, ...per);
    const load = new Array(cycle).fill(0);
    this.cycleMinors = cycle;
    this.minorTable = Array.from({ length: cycle }, () => []);
    const order = this.messages.map((m, i) => i).filter(i => per[i] > 0).sort((a, b) => per[a] - per[b] || a - b);
    for (const i of order) {
      let best = 0, bestMax = Infinity;
      for (let o = 0; o < per[i]; o++) {
        let mx = 0;
        for (let f = o; f < cycle; f += per[i]) mx = Math.max(mx, load[f]);
        if (mx < bestMax - 1e-9) { bestMax = mx; best = o; }
      }
      for (let f = best; f < cycle; f += per[i]) { this.minorTable[f].push(i); load[f] += this.wire[i] + IMG_US; }
    }
    for (const list of this.minorTable) list.sort((a, b) => a - b);
  }

  _planTdma() {
    let off = 0;
    this.tdmaPlan = [];
    this.messages.forEach((m, i) => {
      if (m.isEvent) return;   // event messages are not in the TDMA plan
      this.tdmaPlan.push({ i, offsetUs: off, every: Math.max(1, Math.round(periodOf(m) * 1000 / TIMING.TDMA_FRAME_US)) });
      off += this.wire[i] + TIMING.TDMA_GAP_US;
    });
  }

  // ---- generation (sequential, so the result never depends on the window sizes) -----
  _build(untilUs) {
    if (this.kind === 'bc_frame') this._buildBc(untilUs);
    else if (this.kind === 'tdma') this._buildTdma(untilUs);
    else if (this.kind === 'can_arb') this._buildCan(untilUs);
    else this._buildPeriodic(untilUs);
    this.builtTo = Math.max(this.builtTo, untilUs);
  }

  _m(ev) { return ev.msg || this.messages[ev.i]; }
  _w(ev) { return ev.wire ?? this.wire[ev.i]; }

  _push(i, startUs, latencyUs = 0, extra = null) {
    if (!extra && !this.canSend(this.messages[i])) return;   // powered-off / shed / isolated sources add no load
    const ev = { i, startUs, latencyUs, ...extra };
    let k = this.pending.length;
    while (k > 0 && this.pending[k - 1].startUs > startUs) k--;
    this.pending.splice(k, 0, ev);
  }

  _buildBc(untilUs) {
    const { MINOR_US, IMG_US } = TIMING;
    while (this.nextStartUs < untilUs) {
      const n = this.nextUnit, start = this.nextStartUs;
      const rec = { n, startUs: start, imm: [], spare: [], txs: [], used: 0, over: false, reported: false, end: 0 };
      let t = start;
      const place = (msg, i, wire) => {
        this._push(i, t, 0, { msg, wire, f: n });
        rec.txs.push({ name: msg.name || msg.id, msgId: msg.id, tsSec: t / 1e6, startUs: t - start, durUs: wire });
        t += wire + IMG_US;
      };
      // one immediate burst (one enqueue call) per minor frame; later bursts wait for the following frames
      let head = 0;
      while (head < this.immQ.length && this.immQ[head].afterUs < start && this.immQ[head].burst === this.immQ[0].burst) head++;
      const imm = this.immQ.splice(0, head);
      rec.imm.push(...imm);
      for (const it of imm) if (this.canSend(it.msg)) place(it.msg, -1, it.wire);
      for (const i of this.minorTable[n % this.cycleMinors]) if (this.canSend(this.messages[i])) place(this.messages[i], i, this.wire[i]);
      while (this.spareQ.length && this.spareQ[0].afterUs < start) {
        const it = this.spareQ[0];
        if (this.canSend(it.msg)) {
          if (t - start + it.wire + IMG_US > MINOR_US) break;   // no room left: wait for a later frame
          place(it.msg, -1, it.wire);
        }
        rec.spare.push(this.spareQ.shift());
      }
      rec.used = t - start;
      rec.over = rec.used > MINOR_US;
      rec.end = Math.max((n + 1) * MINOR_US, start + rec.used);   // an overrun starts the next minor frame late
      this.bcRecs.push(rec);
      this.nextUnit++;
      this.nextStartUs = rec.end;
    }
  }

  // Forget minor frames that were generated ahead of time but have not started, returning their
  // aperiodic items to the queues so a later enqueue (or state change) is applied to them.
  _rollbackUnstarted() {
    if (this.kind !== 'bc_frame') return;
    while (this.bcRecs.length && this.bcRecs[this.bcRecs.length - 1].startUs > this.collectedUs) {
      const r = this.bcRecs.pop();
      this.immQ.unshift(...r.imm); this.spareQ.unshift(...r.spare);
      this.nextUnit = r.n; this.nextStartUs = r.startUs;
    }
    this.pending = this.pending.filter(e => e.f === undefined || e.f < this.nextUnit);
    this.builtTo = Math.min(this.builtTo, this.collectedUs);
  }

  _buildTdma(untilUs) {
    const F = TIMING.TDMA_FRAME_US;
    while (this.nextUnit * F < untilUs) {
      const start = this.nextUnit * F;
      for (const p of this.tdmaPlan) if (this.nextUnit % p.every === 0) this._push(p.i, start + p.offsetUs);
      this.nextUnit++;
    }
  }

  _buildPeriodic(untilUs) {
    this.messages.forEach((m, i) => {
      if (m.isEvent) return;
      const p = periodOf(m) * 1000;
      while (this.rel[i] < untilUs) { this._push(i, this.rel[i]); this.rel[i] += p; }
    });
  }

  _buildCan(untilUs) {
    const idOf = (i) => this.messages[i].canId ?? Number.MAX_SAFE_INTEGER;
    for (;;) {
      let now = this.busFree;
      if (!this.queue.length) now = Math.max(now, Math.min(...this.rel));
      if (now >= untilUs) break;
      this.messages.forEach((m, i) => {
        if (m.isEvent) return;
        const p = periodOf(m) * 1000;
        while (this.rel[i] <= now) {
          if (this.queue.some(q => q.i === i)) this.overruns++;   // previous instance never got the bus: overwritten
          else this.queue.push({ i, dueUs: this.rel[i] });
          this.rel[i] += p;
        }
      });
      this.queue.sort((a, b) => idOf(a.i) - idOf(b.i) || a.i - b.i);
      const q = this.queue.shift();
      if (!this.canSend(this.messages[q.i])) continue;   // silent source: it never takes the bus
      this._push(q.i, now, now - q.dueUs, {});
      this.busFree = now + this.wire[q.i];
    }
  }

  // ---- public ---------------------------------------------------------------
  // Queue an aperiodic message. 'spare' copies only fit where a minor frame still has room;
  // 'immediate' copies go first in the next minor frame that has not started, whatever that costs.
  enqueue(msg, { policy = 'spare', count = 1 } = {}) {
    const wire = Math.max(0, this.wireFn(msg) || 100);
    this._rollbackUnstarted();
    const n = Math.max(0, Math.floor(count));
    if (this.kind === 'bc_frame') {
      const q = policy === 'immediate' ? this.immQ : this.spareQ;
      const burst = ++this.burstSeq;
      for (let k = 0; k < n; k++) q.push({ msg, wire, afterUs: this.collectedUs, burst });
      return;
    }
    // other bus types have no minor frames: send the copies back to back from the current time
    const gap = this.kind === 'tdma' ? TIMING.TDMA_GAP_US : 0;
    let t = this.collectedUs;
    for (let k = 0; k < n && this.canSend(msg); k++) { this._push(-1, t, 0, { msg, wire }); t += wire + gap; }
  }

  spareQueued() { return this.spareQ.length; }

  // overrun notifications since the last call
  drainEvents() { const e = this.events; this.events = []; return e; }

  // close: false leaves frames ending by t1 open so recordExternal() can still add to them; the caller
  // then calls closeFrames(t1Sec) once every transaction of the window has been accounted.
  collect(t0Sec, t1Sec, { close = true } = {}) {
    const t1 = Math.round(t1Sec * 1e6);
    this._build(t1);
    const out = [];
    while (this.pending.length && this.pending[0].startUs < t1) {
      const ev = this.pending.shift();
      this._account(ev);
      out.push({ msg: this._m(ev), tsSec: ev.startUs / 1e6, latencyUs: ev.latencyUs });
    }
    for (const r of this.bcRecs) {
      if (r.startUs >= t1) break;
      if (r.over && !r.reported) { this.overruns++; this.events.push({ type: 'overrun', frame: r.n, usedUs: Math.round(r.used) }); }
      r.reported = true;
    }
    if (close) this._closeFrames(t1);
    this.collectedUs = Math.max(this.collectedUs, t1);
    return out;
  }

  closeFrames(t1Sec) { this._closeFrames(Math.round(t1Sec * 1e6)); }

  // Account a transaction this scheduler did not generate (e.g. a gateway-forwarded copy) in the bus load
  // and frame timeline. It is not returned by collect(), so it is never transmitted twice.
  recordExternal(msg, tsSec, wireUs) {
    const us = Math.round(tsSec * 1e6), wire = Math.max(0, wireUs || 0);
    if (this.kind === 'bc_frame') {
      const r = this.bcRecs.find(x => x.startUs <= us && us < x.end);
      if (!r) return;
      r.txs.push({ name: msg.name || msg.id, msgId: msg.id, tsSec: us / 1e6, startUs: us - r.startUs, durUs: wire });
      r.used += wire + TIMING.IMG_US;
      return;
    }
    this._account({ msg, wire, startUs: us });
  }

  // earliest transaction time strictly after afterSec (Infinity if the bus carries nothing)
  nextDueSec(afterSec) {
    const after = Math.round(afterSec * 1e6);
    if (!this.messages.length && !this.immQ.length && !this.spareQ.length && !this.pending.length) return Infinity;
    let until = Math.max(this.builtTo, after);
    let found = Infinity;
    for (let n = 0; n < 4096; n++) {
      this._build(until);
      const ev = this.pending.find(e => e.startUs > after);
      if (ev) { found = ev.startUs / 1e6; break; }
      until += this.frameUs;
    }
    this._rollbackUnstarted();   // looking ahead must not commit minor frames that have not started
    return found;
  }

  _frameOf(us) { return Math.floor(us / this.frameUs); }
  _frameEnd(f) { return (f + 1) * this.frameUs; }

  _account(ev) {
    if (this.kind === 'bc_frame') return;   // bc_frame load is taken from the built minor frame
    const f = this._frameOf(ev.startUs);
    if (f < this.closed) return;
    let rec = this.busy.get(f);
    if (!rec) this.busy.set(f, rec = { usedUs: 0, txs: [] });
    const dur = this._w(ev), m = this._m(ev);
    const gap = this.kind === 'tdma' ? TIMING.TDMA_GAP_US : 0;
    rec.usedUs += dur + gap;
    rec.txs.push({ name: m.name || m.id, msgId: m.id, tsSec: ev.startUs / 1e6, startUs: ev.startUs - f * this.frameUs, durUs: dur });
  }

  _record(usedUs, txs) {
    this.lastLoadPct = usedUs / this.frameUs * 100;
    this.peakLoadPct = Math.max(this.peakLoadPct, this.lastLoadPct);
    this.loadHistory.push(this.lastLoadPct);
    if (this.loadHistory.length > HISTORY_LEN) this.loadHistory.shift();
    this.current = txs;
    this.closed++;
  }

  _closeFrames(t1) {
    if (this.kind === 'bc_frame') {
      while (this.bcRecs.length && this.bcRecs[0].end <= t1) {
        const r = this.bcRecs.shift();
        if (r.over) this.lastOverrun = { frameIdx: r.n, atSec: r.startUs / 1e6, usedUs: r.used, current: r.txs.map(t => ({ ...t })) };
        this._record(r.used, r.txs);
      }
      return;
    }
    while (this._frameEnd(this.closed) <= t1) {
      const rec = this.busy.get(this.closed) || { usedUs: 0, txs: [] };
      this.busy.delete(this.closed);
      if (this.kind === 'tdma' && rec.usedUs > this.frameUs) this.overruns++;
      this._record(rec.usedUs, rec.txs);
    }
  }

  stats() {
    return {
      kind: this.kind, frameUs: this.frameUs, frameIdx: this.closed,
      lastLoadPct: this.lastLoadPct, peakLoadPct: this.peakLoadPct, overruns: this.overruns,
      lastOverrun: this.lastOverrun ? { ...this.lastOverrun, current: this.lastOverrun.current.map(t => ({ ...t })) } : null,
      loadHistory: this.loadHistory.slice(), current: this.current.map(t => ({ ...t })),
    };
  }
}

export function createBusScheduler(busCfg, messages, { wireUs, canSend = null }) {
  return new BusScheduler(busCfg, messages, wireUs, canSend);
}
