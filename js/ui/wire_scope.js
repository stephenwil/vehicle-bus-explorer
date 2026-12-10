// Wire & Timing View: per-bus load meters, frame timeline (true µs scale), scope plot of the selected
// frame's wire trace, logic-analyser lanes, and MIL-STD-704 / MIL-STD-1275 Power Rail Monitor.
// Trace data comes from frameToTrace() (js/core/wire_trace.js); timing from sim.getBusTiming().

import { BUS_META } from '../core/bus_protocols.js';
import { frameToTrace } from '../core/wire_trace.js';
import { busCondition } from '../core/warnings.js';

const MONO = 'ui-monospace, monospace';
const view = { zoom: 1, pan: 0 };   // shared time window for scope and logic analyser
const clampPan = () => { view.pan = Math.min(Math.max(0, view.pan), view.zoom - 1); };   // never pan past either end
export function scopeZoom(f) { view.zoom = Math.min(64, Math.max(1, view.zoom * f)); clampPan(); }
export function scopePan(d) { view.pan += d; clampPan(); }

export function renderWireAndTiming(busListEl, timelineCanvas, scopeCanvas, logicCanvas, powerEl, sim, selectedBusId, onSelectBus, onSelectFrame) {
  if (!sim.config) return;

  const buses = Array.from(sim.busState.values());
  if (!selectedBusId || !sim.busState.has(selectedBusId)) {
    selectedBusId = buses[0]?.id;
  }

  // 1. Bus Health & Frame Slot Timeline cards
  busListEl.innerHTML = buses.map(bs => {
    const meta = BUS_META[bs.protocol];
    const hist = sim.busHistory.get(bs.id) || [];
    const sel = bs.id === selectedBusId;

    let statusText = 'NOMINAL';
    let statusCls = 'ok';
    if (bs.protocol === '1553B' || bs.protocol === '1760E') {
      if (!bs.channelAOk && !bs.channelBOk) { statusText = 'BUS A+B OPEN'; statusCls = 'err'; }
      else if (!bs.channelAOk) { statusText = 'FAILOVER → BUS B'; statusCls = 'warn'; }
      else if (!bs.channelBOk) { statusText = 'BUS A ONLY (B OPEN)'; statusCls = 'warn'; }
      else { statusText = 'BUS A ACTIVE · B STBY'; }
    } else if (bs.protocol === 'STANAG3910') {
      if (!bs.channelAOk && !bs.channelBOk) { statusText = 'OPT STAR A+B DARK'; statusCls = 'err'; }
      else if (!bs.channelAOk) { statusText = 'FAILOVER → OPT STAR B'; statusCls = 'warn'; }
      else if (!bs.channelBOk) { statusText = 'OPT STAR A ONLY'; statusCls = 'warn'; }
      else { statusText = 'OPT STAR A ACTIVE · 20M'; }
    } else if (bs.protocol === 'AS5643') {
      if (bs.loopCuts >= 2) { statusText = 'LOOP SPLIT (2 CUTS)'; statusCls = 'err'; }
      else if (bs.loopCuts === 1) { statusText = 'LOOP HEALED (STBY ACTIVE)'; statusCls = 'warn'; }
      else { statusText = 'LOOP CLOSED · TRIPLEX'; }
    } else if (bs.protocol === 'FC') {
      if (!bs.channelAOk && !bs.channelBOk) { statusText = 'SW-A + SW-B OFFLINE'; statusCls = 'err'; }
      else if (!bs.channelAOk) { statusText = 'FAILOVER → SW-B (2GFC)'; statusCls = 'warn'; }
      else if (!bs.channelBOk) { statusText = 'SW-A ONLY (2GFC)'; statusCls = 'warn'; }
      else { statusText = 'SW-A ACTIVE · SW-B STBY'; }
    } else if (bs.protocol === 'J1939' || bs.protocol === 'CAN11') {
      statusText = `${bs.canMode} · TEC ${bs.tec} / REC ${bs.rec}${!bs.termAOk ? ' · 120Ω!' : ''}`;
      statusCls = bs.canMode === 'BUS-OFF' ? 'err' : (bs.canMode === 'ERROR-PASSIVE' || !bs.termAOk || bs.shortCanH) ? 'warn' : 'ok';
    } else if (bs.protocol === 'GBE') {
      if (bs.switchFailed) { statusText = 'SWITCH OFFLINE'; statusCls = 'err'; }
      else statusText = `${bs.rateGbps || 1} Gbps SWITCHED`;
    } else if (bs.protocol === 'ARINC818') {
      if (bs.fiberCut) { statusText = 'FIBER DARK'; statusCls = 'err'; }
      else statusText = `${bs.rateGbps || 3.19} Gbps OPTICAL`;
    }
    // Bus Controller state first, worded as on the caution / warning panel
    const cond = busCondition(bs);
    if (cond.silent) { statusText = `BC SILENT · ${statusText}`; statusCls = 'err'; }
    else if (cond.backupBc) {
      const b = sim.nodeState.get(bs.activeBc);
      statusText = `BACKUP BC ${b?.short || b?.name || bs.activeBc} · ${statusText}`;
      if (statusCls !== 'err') statusCls = 'warn';
    }

    const slots = hist.slice(-26).map(h => {
      const c = !h.ok ? '#ef4444' : h.isFailover ? '#fbbf24' : meta.color;
      return `<i style="background:${c};opacity:${h.ok ? 0.85 : 1}" title="${h.label}"></i>`;
    }).join('');

    const tm = sim.getBusTiming(bs.id);
    const load = tm ? Math.min(100, tm.lastLoadPct) : 0, peak = tm ? Math.min(100, tm.peakLoadPct) : 0;
    const loadCol = !tm ? meta.color : tm.lastLoadPct > 100 ? '#ef4444' : tm.lastLoadPct > 80 ? '#f59e0b' : meta.color;
    const loadHtml = tm ? `<div class="load-row" title="Bus load: last closed frame / peak">
        <div class="load-track"><div class="load-fill" style="width:${load}%;background:${loadCol}"></div><div class="load-peak" style="left:${peak}%"></div></div>
        <span class="mono">${tm.lastLoadPct.toFixed(1)}% <small>pk ${tm.peakLoadPct.toFixed(1)}%</small>${tm.overruns ? ` <b class="ovr">OVR ${tm.overruns}</b>` : ''}${tm.spareQueued ? ` <b class="spare">+${tm.spareQueued}</b>` : ''}</span>
      </div>` : '';

    return `<div class="bus-row ${sel ? 'sel' : ''}" data-bus="${bs.id}">
      <div class="bus-top">
        <span><b style="color:${meta.color}">${bs.name}</b> <small class="muted">L${bs.layer}</small></span>
        <span class="st ${statusCls}">${statusText}</span>
      </div>
      ${loadHtml}
      <div class="bus-slots">${slots || '<span class="muted">idle</span>'}</div>
      <div class="bus-meta"><span>TX: ${bs.txCount} · ERR: ${bs.errCount}</span><span>${bs.bitrate ? (bs.bitrate / 1000) + ' kbps' : meta.rateLabel}</span></div>
    </div>`;
  }).join('');

  busListEl.querySelectorAll('.bus-row').forEach(el => {
    el.onclick = () => onSelectBus(el.dataset.bus);
  });

  // 2. Frame timeline, scope and logic analyser for the selected bus
  const activeBus = sim.busState.get(selectedBusId);
  if (activeBus) {
    drawTimeline(timelineCanvas, activeBus, sim.getBusTiming(activeBus.id), sim, onSelectFrame);
    const sf = sim.selectedFrame;
    const frame = sf && sf.busId === activeBus.id && sf.decoded ? sf : activeBus.lastFrame;
    const trace = frameToTrace(frame);
    const dead = busDead(activeBus);
    drawScope(scopeCanvas, activeBus, trace, frame, dead);
    drawLogic(logicCanvas, activeBus, trace, dead);
  }

  // 3. MIL-STD-704 / MIL-STD-1275 / ISO 16750 Power Rail SWaP-C Monitor
  const pwr = sim.getPowerTelemetry();
  const barPct = Math.min(100, pwr.loadPct);
  const barCol = pwr.shedding ? '#ef4444' : pwr.loadPct > 85 ? '#f59e0b' : '#22c55e';
  powerEl.innerHTML = `
    <div class="kv">
      <span>Standard / Rail</span><span>${pwr.standard} · ${pwr.railLabel}</span>
      <span>Demand / Available</span><span><b>${Math.round(pwr.demand)} ${pwr.unit}</b> / ${Math.round(pwr.availableCapacity)} ${pwr.unit} (${Math.round(pwr.loadPct)}%)</span>
      <span>Generator / APU</span><span>${pwr.genFail ? '<b style="color:#ef4444">MAIN GEN FAIL</b>' : '<b style="color:#22c55e">GEN NOMINAL</b>'} · APU ${pwr.apuOn ? '<b style="color:#38bdf8">ONLINE</b>' : 'OFF'}</span>
    </div>
    <div class="pwr-track"><div class="pwr-fill" style="width:${barPct}%;background:${barCol}"></div></div>
    ${pwr.shedding ? '<div class="pwr-warn">⚡ LOAD SHEDDING ACTIVE: Layer 2/3 mission loads shed to protect Layer 1 flight/fire-control rail. Enable APU in Controls to restore!</div>' : ''}
  `;
}

function busDead(bs) {
  return ((bs.protocol === '1553B' || bs.protocol === '1760E' || bs.protocol === 'STANAG3910' || bs.protocol === 'FC') && !bs.channelAOk && !bs.channelBOk)
    || (bs.protocol === 'AS5643' && bs.loopCuts >= 2)
    || (bs.protocol === 'GBE' && bs.switchFailed)
    || (bs.protocol === 'ARINC818' && bs.fiberCut)
    || ((bs.protocol === 'J1939' || bs.protocol === 'CAN11') && bs.canMode === 'BUS-OFF');
}

function fmtUs(us) {
  if (us >= 1000) return (us / 1000).toFixed(us % 1000 ? 2 : 0) + ' ms';
  return (Math.round(us * 10) / 10) + ' µs';
}

function clear(ctx, w, h) { ctx.fillStyle = '#060b14'; ctx.fillRect(0, 0, w, h); }

// ── Frame timeline: the last closed frame's transactions as boxes at true µs scale ─────────────
function drawTimeline(canvas, bs, tm, sim, onSelectFrame) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, meta = BUS_META[bs.protocol];
  clear(ctx, w, h);
  canvas._hits = [];
  if (!tm || !tm.frameUs) return;
  const x0 = 6, uw = w - 12, top = 22, bh = h - top - 16;
  // Keep the recent overrun visible long enough to inspect its transactions beyond the minor-frame boundary.
  if (tm.lastOverrun && sim.simTime - tm.lastOverrun.atSec <= 1) {
    canvas._busy = { idx: tm.lastOverrun.frameIdx, current: tm.lastOverrun.current, late: true };
  } else if (tm.current.length) {
    canvas._busy = { idx: tm.frameIdx, current: tm.current, late: false };
  } else if (canvas._busyBus !== bs.id) {
    canvas._busy = null;
  }
  canvas._busyBus = bs.id;
  const shown = canvas._busy ? canvas._busy.current : [];
  const spanUs = shown.reduce((end, tx) => Math.max(end, tx.startUs + tx.durUs), tm.frameUs);
  const perDiv = tm.kind === 'bc_frame' ? 1250 : spanUs / 10;
  const px = us => x0 + us / spanUs * uw;
  ctx.font = `10px ${MONO}`;
  ctx.textAlign = 'left'; ctx.fillStyle = meta.color;
  ctx.fillText(`${tm.kind.toUpperCase()} FRAME · ${fmtUs(tm.frameUs)}${spanUs > tm.frameUs ? ' · LATE' : ''}`, 8, 13);
  ctx.textAlign = 'right'; ctx.fillStyle = '#94a3b8';
  ctx.fillText(`${fmtUs(perDiv)}/div · ${tm.lastLoadPct.toFixed(1)}% busy`, w - 8, 13);
  ctx.strokeStyle = '#132238'; ctx.lineWidth = 1;
  for (let d = 0; d * perDiv <= spanUs + 1; d++) {
    const x = Math.round(px(d * perDiv)) + 0.5;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + bh); ctx.stroke();
  }
  ctx.strokeRect(x0 + 0.5, top + 0.5, uw, bh);
  if (canvas._busy?.late) {
    ctx.fillStyle = '#f59e0b'; ctx.textAlign = 'left';
    ctx.fillText(`(late frame #${canvas._busy.idx} · recent overrun)`, 8, h - 3);
  } else if (canvas._busy && !tm.current.length) {
    ctx.fillStyle = '#64748b'; ctx.textAlign = 'left';
    ctx.fillText(`(frame #${tm.frameIdx} idle: showing last busy frame #${canvas._busy.idx})`, 8, h - 3);
  }
  const sel = sim.selectedFrame;
  shown.forEach((tx, i) => {
    const x = px(tx.startUs), bw = Math.max(2, tx.durUs / spanUs * uw);
    const isSel = sel && sel.busId === bs.id && sel.msgId === tx.msgId && Math.abs(sel.ts - tx.tsSec) < 0.002;
    ctx.fillStyle = meta.color; ctx.globalAlpha = isSel ? 1 : (i % 2 ? 0.6 : 0.8);
    ctx.fillRect(x, top + 3, bw, bh - 6);
    ctx.globalAlpha = 1;
    if (isSel) { ctx.strokeStyle = '#fff'; ctx.strokeRect(x - 0.5, top + 2.5, bw + 1, bh - 5); }
    canvas._hits.push({ x, w: Math.max(bw, 4), tx });
  });
  if (!shown.length) { ctx.fillStyle = '#64748b'; ctx.textAlign = 'center'; ctx.fillText(tm.frameIdx > 0 ? `frame #${tm.frameIdx} idle: no transactions` : 'no frame closed yet', w / 2, top + bh / 2 + 3); }
  ctx.fillStyle = '#64748b'; ctx.textAlign = 'left';
  if (!(canvas._busy && !tm.current.length)) ctx.fillText('0', x0, h - 3);
  ctx.textAlign = 'right'; ctx.fillText(fmtUs(spanUs), w - 6, h - 3);

  const find = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * w / r.width;
    return canvas._hits.find(hh => x >= hh.x - 1 && x <= hh.x + hh.w + 1);
  };
  canvas.onmousemove = (e) => { const hit = find(e); canvas.title = hit ? `${hit.tx.name} · +${fmtUs(hit.tx.startUs)} · ${fmtUs(hit.tx.durUs)} (click to scope)` : ''; };
  canvas.onclick = (e) => {
    const hit = find(e);
    if (!hit) return;
    let best = null, bd = Infinity;
    for (const f of sim.log) {
      if (f.busId !== bs.id || f.isSystem || f.msgId !== hit.tx.msgId) continue;
      const d = Math.abs(f.ts - hit.tx.tsSec);
      if (d < bd) { bd = d; best = f; }
    }
    if (best) onSelectFrame(best);
  };
}

// Visible time window of a trace given zoom/pan
function timeWindow(trace) {
  const span = trace.durationUs / view.zoom;
  const t0 = Math.min(Math.max(0, view.pan * span), trace.durationUs - span);
  return { t0, t1: t0 + span, span };
}

// ── Scope: the voltage trace of the selected frame ─────────────────────────────────────────────
function drawScope(canvas, bs, trace, frame, dead) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, meta = BUS_META[bs.protocol];
  clear(ctx, w, h);
  ctx.strokeStyle = '#132238'; ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) { const x = Math.round(i * w / 10) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let i = 0; i <= 6; i++) { const y = Math.round(i * h / 6) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  const mid = h * 0.54;
  ctx.strokeStyle = '#1e3a5f'; ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();

  ctx.font = `700 10.5px ${MONO}`; ctx.textAlign = 'left'; ctx.fillStyle = meta.color;
  ctx.fillText(`SCOPE · ${meta.short}`, 8, 15);
  ctx.textAlign = 'right';

  if (dead) {
    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w - 8, mid); ctx.stroke();
    ctx.fillStyle = '#ef4444'; ctx.fillText('NO CARRIER / LINK DOWN', w - 8, 15);
    return;
  }
  if (!trace.samples.length) {
    ctx.fillStyle = '#64748b'; ctx.textAlign = 'center';
    ctx.fillText('no frame on this bus yet', w / 2, mid);
    return;
  }

  const { t0, t1, span } = timeWindow(trace);
  const vmax = Math.max(1, ...trace.samples.map(s => Math.abs(s.v)));
  const amp = (h * 0.5 - 30) / vmax * 0.95;
  const X = t => 8 + (t - t0) / span * (w - 16), Y = v => mid - v * amp;
  const stuck = bs.shortCanH && (bs.protocol === 'J1939' || bs.protocol === 'CAN11');
  ctx.strokeStyle = stuck ? '#ef4444' : (!bs.channelAOk && bs.activeChannel === 'B') ? '#fbbf24' : meta.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const S = trace.samples;
  let started = false, prev = null;
  const clipX = x => Math.min(w - 8, Math.max(8, x));
  for (let i = 0; i < S.length; i++) {
    const nextT = i + 1 < S.length ? S[i + 1].tUs : trace.durationUs;
    if (nextT < t0 || S[i].tUs > t1) continue;
    const xa = clipX(X(S[i].tUs)), xb = clipX(X(nextT)), y = Y(S[i].v);
    if (!started) { ctx.moveTo(xa, y); started = true; } else if (prev !== y) ctx.lineTo(xa, y);
    ctx.lineTo(xb, y); prev = y;
  }
  ctx.stroke();

  ctx.font = `10px ${MONO}`; ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'right';
  const note = stuck ? 'CAN-H SHORTED TO 0V!' : (!bs.termAOk && (bs.protocol === 'J1939' || bs.protocol === 'CAN11')) ? '60Ω→120Ω RINGING!' : `${frame?.headerLabel || ''} · ${bs.activeChannel ? 'Ch ' + bs.activeChannel + ' · ' : ''}${fmtUs(trace.durationUs)}`;
  if (stuck || !bs.termAOk) ctx.fillStyle = stuck ? '#ef4444' : '#f59e0b';
  ctx.textAlign = 'left'; ctx.fillText(note, 8, 29);
  ctx.fillStyle = '#64748b'; ctx.textAlign = 'left';
  ctx.fillText(`${fmtUs(span / 10)}/div · ±${vmax}${trace.unit} · zoom ×${view.zoom}`, 8, h - 5);
  ctx.textAlign = 'right'; ctx.fillText(`${fmtUs(t0)} → ${fmtUs(t1)}`, w - 8, h - 5);
}

// ── Logic analyser: one row per lane, labelled field spans ─────────────────────────────────────
const LANE_ORDER = ['word', 'field', 'label', 'sdi', 'data', 'ssm', 'parity', 'optical', 'gap', 'packet', 'stuff', 'flag', 'delimiter'];
const MIN_SPAN_PX = 3;

function drawLogic(canvas, bs, trace, dead) {
  const lanes = [...new Set(trace.fields.map(f => f.lane))]
    .sort((a, b) => (LANE_ORDER.indexOf(a) + 1 || 99) - (LANE_ORDER.indexOf(b) + 1 || 99));
  const rowH = 26, top = 20;
  canvas.height = top + Math.max(1, lanes.length) * rowH + 4;
  const ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height, meta = BUS_META[bs.protocol];
  clear(ctx, w, h);
  ctx.font = `700 10.5px ${MONO}`; ctx.textAlign = 'left'; ctx.fillStyle = meta.color;
  ctx.fillText('LOGIC ANALYSER · field spans', 8, 14);
  canvas._spans = [];
  if (dead || !lanes.length) {
    ctx.font = `10px ${MONO}`; ctx.fillStyle = '#64748b'; ctx.textAlign = 'center';
    ctx.fillText(dead ? 'no carrier' : 'no frame', w / 2, top + 14);
    return;
  }
  const { t0, span } = timeWindow(trace);
  const gut = 44, X = t => gut + (t - t0) / span * (w - gut - 6);
  lanes.forEach((lane, li) => {
    const y = top + li * rowH;
    ctx.fillStyle = '#0b1424'; ctx.fillRect(gut, y + 2, w - gut - 6, rowH - 4);
    ctx.font = `9px ${MONO}`; ctx.fillStyle = '#64748b'; ctx.textAlign = 'left';
    ctx.fillText(lane, 4, y + rowH / 2 + 3);
    ctx.save();
    ctx.beginPath(); ctx.rect(gut, y, w - gut - 6, rowH); ctx.clip();
    for (const f of trace.fields) {
      if (f.lane !== lane || f.endUs < t0 || f.startUs > t0 + span) continue;
      const xa = X(f.startUs), xb = X(f.endUs), fw = Math.max(MIN_SPAN_PX, xb - xa);
      ctx.fillStyle = f.error ? '#7f1d1d' : lane === 'stuff' ? '#f59e0b' : lane === 'gap' ? '#1e293b' : meta.color;
      ctx.globalAlpha = f.error ? 1 : lane === 'gap' ? 1 : 0.28;
      ctx.fillRect(xa, y + 3, fw - 1, rowH - 6);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = f.error ? '#ef4444' : lane === 'stuff' ? '#f59e0b' : meta.color;
      ctx.lineWidth = f.error ? 1.5 : 1;
      ctx.strokeRect(xa + 0.5, y + 3.5, fw - 2, rowH - 7);
      const text = f.value && f.value !== f.label ? `${f.label} ${f.value}` : f.label;
      ctx.font = `9.5px ${MONO}`; ctx.textAlign = 'left';
      ctx.fillStyle = f.error ? '#fecaca' : '#e2e8f0';
      const short = ctx.measureText(f.label).width + 6 < fw ? (ctx.measureText(text).width + 6 < fw ? text : f.label) : '';
      if (short) ctx.fillText(short, xa + 3, y + rowH / 2 + 3);
      canvas._spans.push({ xa, xb: xa + fw, y, f });
    }
    ctx.restore();
  });
  canvas.onmousemove = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * w / r.width, y = (e.clientY - r.top) * h / r.height;
    const hit = canvas._spans.find(s => x >= s.xa && x <= s.xb && y >= s.y && y < s.y + rowH);
    canvas.title = hit ? `${hit.f.lane}: ${hit.f.label} = ${hit.f.value}${hit.f.error ? ' (ERROR)' : ''} · ${fmtUs(hit.f.startUs)}–${fmtUs(hit.f.endUs)}` : '';
  };
}
