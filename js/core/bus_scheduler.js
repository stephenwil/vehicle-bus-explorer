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
  constructor(busCfg, messages, wireUs) {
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
    this.lastLoadPct = 0; this.peakLoadPct = 0; this.overruns = 0;
    this.loadHistory = []; this.current = [];
  }

  _firstRelease(m, i) {
    const p = periodOf(m) * 1000;
    return this.kind === 'periodic' ? (i * 17000) % p : 0;
  }

  // ---- planning ---------------------------------------------------------------
  _planBc() {
    const { IMG_US } = TIMING;
    const per = this.messages.map((m) => quantisePeriodMinors(periodOf(m)));
    const cycle = Math.max(1, ...per);
    const load = new Array(cycle).fill(0);
    this.cycleMinors = cycle;
    this.minorTable = Array.from({ length: cycle }, () => []);
    const order = this.messages.map((m, i) => i).sort((a, b) => per[a] - per[b] || a - b);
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
    this.tdmaPlan = this.messages.map((m, i) => {
      const o = off;
      off += this.wire[i] + TIMING.TDMA_GAP_US;
      return { i, offsetUs: o, every: Math.max(1, Math.round(periodOf(m) * 1000 / TIMING.TDMA_FRAME_US)) };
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

  _push(i, startUs, latencyUs = 0) {
    const ev = { i, startUs, latencyUs };
    let k = this.pending.length;
    while (k > 0 && this.pending[k - 1].startUs > startUs) k--;
    this.pending.splice(k, 0, ev);
  }

  _buildBc(untilUs) {
    const { MINOR_US, IMG_US } = TIMING;
    while (this.nextUnit * MINOR_US < untilUs) {
      const start = this.nextUnit * MINOR_US;
      let t = start;
      for (const i of this.minorTable[this.nextUnit % this.cycleMinors]) {
        this._push(i, t);
        t += this.wire[i] + IMG_US;
      }
      this.nextUnit++;
    }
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
        const p = periodOf(m) * 1000;
        while (this.rel[i] <= now) {
          if (this.queue.some(q => q.i === i)) this.overruns++;   // previous instance never got the bus: overwritten
          else this.queue.push({ i, dueUs: this.rel[i] });
          this.rel[i] += p;
        }
      });
      this.queue.sort((a, b) => idOf(a.i) - idOf(b.i) || a.i - b.i);
      const q = this.queue.shift();
      this._push(q.i, now, now - q.dueUs);
      this.busFree = now + this.wire[q.i];
    }
  }

  // ---- public ---------------------------------------------------------------
  collect(t0Sec, t1Sec) {
    const t1 = Math.round(t1Sec * 1e6);
    this._build(t1);
    const out = [];
    while (this.pending.length && this.pending[0].startUs < t1) {
      const ev = this.pending.shift();
      this._account(ev);
      out.push({ msg: this.messages[ev.i], tsSec: ev.startUs / 1e6, latencyUs: ev.latencyUs });
    }
    this._closeFrames(t1);
    return out;
  }

  // earliest transaction time strictly after afterSec (Infinity if the bus carries nothing)
  nextDueSec(afterSec) {
    const after = Math.round(afterSec * 1e6);
    if (!this.messages.length) return Infinity;
    let until = Math.max(this.builtTo, after);
    for (let n = 0; n < 4096; n++) {
      this._build(until);
      const ev = this.pending.find(e => e.startUs > after);
      if (ev) return ev.startUs / 1e6;
      until += this.frameUs;
    }
    return Infinity;
  }

  _frameOf(us) { return Math.floor(us / this.frameUs); }
  _frameEnd(f) { return (f + 1) * this.frameUs; }

  _account(ev) {
    const f = this._frameOf(ev.startUs);
    if (f < this.closed) return;
    let rec = this.busy.get(f);
    if (!rec) this.busy.set(f, rec = { usedUs: 0, txs: [] });
    const dur = this.wire[ev.i];
    const gap = this.kind === 'bc_frame' ? TIMING.IMG_US : this.kind === 'tdma' ? TIMING.TDMA_GAP_US : 0;
    rec.usedUs += dur + gap;
    rec.txs.push({ name: this.messages[ev.i].name || this.messages[ev.i].id, startUs: ev.startUs - f * this.frameUs, durUs: dur });
  }

  _closeFrames(t1) {
    while (this._frameEnd(this.closed) <= t1) {
      const rec = this.busy.get(this.closed) || { usedUs: 0, txs: [] };
      this.busy.delete(this.closed);
      this.lastLoadPct = rec.usedUs / this.frameUs * 100;
      this.peakLoadPct = Math.max(this.peakLoadPct, this.lastLoadPct);
      this.loadHistory.push(this.lastLoadPct);
      if (this.loadHistory.length > HISTORY_LEN) this.loadHistory.shift();
      if ((this.kind === 'bc_frame' || this.kind === 'tdma') && rec.usedUs > this.frameUs) this.overruns++;
      this.current = rec.txs;
      this.closed++;
    }
  }

  stats() {
    return {
      kind: this.kind, frameUs: this.frameUs, frameIdx: this.closed,
      lastLoadPct: this.lastLoadPct, peakLoadPct: this.peakLoadPct, overruns: this.overruns,
      loadHistory: this.loadHistory.slice(), current: this.current.map(t => ({ ...t })),
    };
  }
}

export function createBusScheduler(busCfg, messages, { wireUs }) {
  return new BusScheduler(busCfg, messages, wireUs);
}
