// Wire & Timing View: Bus Schedule / Utilization strips, Physical Layer Oscilloscope
// (Manchester II, ±10V Bipolar RZ, CAN-H/CAN-L differential with short/terminator distortion,
// Optical NRZ eye), and MIL-STD-704 / MIL-STD-1275 Power Rail Monitor.

import { BUS_META } from '../core/bus_protocols.js';

export function renderWireAndTiming(busListEl, scopeCanvas, powerEl, sim, selectedBusId, onSelectBus) {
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

    const slots = hist.slice(-26).map(h => {
      const c = !h.ok ? '#ef4444' : h.isFailover ? '#fbbf24' : meta.color;
      return `<i style="background:${c};opacity:${h.ok ? 0.85 : 1}" title="${h.label}"></i>`;
    }).join('');

    return `<div class="bus-row ${sel ? 'sel' : ''}" data-bus="${bs.id}">
      <div class="bus-top">
        <span><b style="color:${meta.color}">${bs.name}</b> <small class="muted">L${bs.layer}</small></span>
        <span class="st ${statusCls}">${statusText}</span>
      </div>
      <div class="bus-slots">${slots || '<span class="muted">idle</span>'}</div>
      <div class="bus-meta"><span>TX: ${bs.txCount} · ERR: ${bs.errCount}</span><span>${bs.bitrate ? (bs.bitrate / 1000) + ' kbps' : meta.rateLabel}</span></div>
    </div>`;
  }).join('');

  busListEl.querySelectorAll('.bus-row').forEach(el => {
    el.onclick = () => onSelectBus(el.dataset.bus);
  });

  // 2. Physical Layer Oscilloscope Canvas for selected bus
  const activeBus = sim.busState.get(selectedBusId);
  if (activeBus) drawScope(scopeCanvas, activeBus);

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

function drawScope(canvas, bs) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const meta = BUS_META[bs.protocol];

  ctx.fillStyle = '#060b14';
  ctx.fillRect(0, 0, w, h);

  // Graticule grid
  ctx.strokeStyle = '#132238';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y < h; y += 26) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

  const mid = h * 0.54;
  ctx.strokeStyle = '#1e3a5f';
  ctx.beginPath(); ctx.moveTo(0, mid); ctx.lineTo(w, mid); ctx.stroke();

  // Header label
  ctx.textAlign = 'left';
  ctx.fillStyle = meta.color;
  ctx.font = '700 10.5px ui-monospace, monospace';
  ctx.fillText(`SCOPE · ${meta.short} (${bs.id})`, 8, 15);

  const dead = ((bs.protocol === '1553B' || bs.protocol === '1760E' || bs.protocol === 'STANAG3910' || bs.protocol === 'FC') && !bs.channelAOk && !bs.channelBOk)
    || (bs.protocol === 'AS5643' && bs.loopCuts >= 2)
    || (bs.protocol === 'GBE' && bs.switchFailed)
    || (bs.protocol === 'ARINC818' && bs.fiberCut)
    || ((bs.protocol === 'J1939' || bs.protocol === 'CAN11') && bs.canMode === 'BUS-OFF');

  if (dead) {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(8, mid); ctx.lineTo(w - 8, mid); ctx.stroke();
    ctx.fillStyle = '#ef4444';
    ctx.textAlign = 'right';
    ctx.fillText('NO CARRIER / LINK DOWN', w - 8, 15);
    return;
  }

  // Extract recent bit pattern from last frame
  let bits = [1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1];
  if (bs.lastFrame?.decoded) {
    const d = bs.lastFrame.decoded;
    if (d.words?.[0]?.bits) bits = d.words[0].bits.split('').map(Number);
    else if (d.lsCmd?.words?.[0]?.bits) bits = d.lsCmd.words[0].bits.split('').map(Number);
    else if (d.bits) bits = d.bits.slice(0, 18).split('').map(Number);
    else if (d.wireBits) bits = d.wireBits.slice(0, 22);
  }

  const x0 = 10;
  const usableW = w - 20;

  if (bs.protocol === '1553B' || bs.protocol === '1760E') {
    // Manchester II Bi-Phase: 3µs sync pulse + mid-bit transitions
    ctx.strokeStyle = !bs.channelAOk ? '#fbbf24' : meta.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const bw = usableW / (bits.length + 3);
    let x = x0;
    ctx.moveTo(x, mid - 34);
    ctx.lineTo(x + bw * 1.5, mid - 34);
    ctx.lineTo(x + bw * 1.5, mid + 34);
    ctx.lineTo(x + bw * 3, mid + 34);
    x += bw * 3;
    for (const b of bits) {
      const y1 = b ? mid - 30 : mid + 30;
      const y2 = b ? mid + 30 : mid - 30;
      ctx.lineTo(x, y1);
      ctx.lineTo(x + bw * 0.5, y1);
      ctx.lineTo(x + bw * 0.5, y2);
      ctx.lineTo(x + bw, y2);
      x += bw;
    }
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText(`Ch ${bs.activeChannel} · 1.0 Mbps Manchester II`, w - 8, 15);
  } else if (bs.protocol === 'STANAG3910') {
    // Dual trace: Left = 1 Mbps 1553B LS Action Word, Right = 20 Mbps 850nm Optical Burst
    const splitX = x0 + usableW * 0.42;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const bw = (splitX - x0 - 8) / 8;
    let x = x0;
    for (let i = 0; i < 8; i++) {
      const b = bits[i % bits.length];
      const y1 = b ? mid - 26 : mid + 26;
      const y2 = b ? mid + 26 : mid - 26;
      if (i === 0) ctx.moveTo(x, y1);
      else ctx.lineTo(x, y1);
      ctx.lineTo(x + bw * 0.5, y1);
      ctx.lineTo(x + bw * 0.5, y2);
      ctx.lineTo(x + bw, y2);
      x += bw;
    }
    ctx.stroke();
    // 20 Mbps Optical HS Burst (dense high-frequency optical pulses)
    ctx.strokeStyle = !bs.channelAOk ? '#fbbf24' : meta.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let px = splitX + 10; px <= w - 10; px += 4) {
      const hi = ((px >> 2) ^ bits[px % bits.length]) & 1;
      const y = hi ? mid - 32 : mid + 28;
      if (px === splitX + 10) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();
    ctx.fillStyle = !bs.channelAOk ? '#fbbf24' : '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText(`Star ${bs.activeChannel} · 1M LS → 20M Optical`, w - 8, 15);
  } else if (bs.protocol === 'ARINC429') {
    // ±10V Bipolar Return-to-Zero
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const bw = usableW / bits.length;
    let x = x0;
    ctx.moveTo(x, mid);
    for (const b of bits) {
      const y = b ? mid - 34 : mid + 34;
      ctx.lineTo(x, y);
      ctx.lineTo(x + bw * 0.5, y);
      ctx.lineTo(x + bw * 0.5, mid);
      ctx.lineTo(x + bw, mid);
      x += bw;
    }
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    ctx.fillText('+10V / 0V / -10V Bipolar RZ', w - 8, 15);
  } else if (bs.protocol === 'J1939' || bs.protocol === 'CAN11') {
    // Differential CAN-H (green) and CAN-L (cyan)
    const bw = usableW / bits.length;
    const ring = !bs.termAOk ? 11 : 0;
    const drawLine = (isHigh, col) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      let x = x0;
      for (let i = 0; i < bits.length; i++) {
        const dom = bits[i] === 0; // CAN dominant = 0
        let y = mid;
        if (bs.shortCanH && isHigh) {
          y = h - 12; // CAN-H shorted to 0V GND!
        } else if (dom) {
          y = isHigh ? mid - 32 : mid + 32;
        }
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        if (ring && dom) {
          ctx.lineTo(x + bw * 0.2, y + (isHigh ? -ring : ring));
          ctx.lineTo(x + bw * 0.4, y + (isHigh ? ring * 0.5 : -ring * 0.5));
        }
        ctx.lineTo(x + bw, y);
        x += bw;
      }
      ctx.stroke();
    };
    drawLine(true, bs.shortCanH ? '#ef4444' : '#22c55e');
    drawLine(false, '#38bdf8');
    ctx.fillStyle = bs.shortCanH ? '#ef4444' : !bs.termAOk ? '#f59e0b' : '#94a3b8';
    ctx.textAlign = 'right';
    const note = bs.shortCanH ? 'CAN-H SHORTED TO 0V!' : !bs.termAOk ? '60Ω→120Ω RINGING!' : `CAN-H (3.5V) / CAN-L (1.5V) · ${bs.bitrate ? (bs.bitrate / 1000) + 'k' : '500k'}`;
    ctx.fillText(note, w - 8, 15);
  } else {
    // High-speed AS5643 (1394b S400b) / 2GFC / GbE / ARINC 818 Optical Eye Diagram
    ctx.strokeStyle = (bs.protocol === 'AS5643' && bs.loopCuts === 1) || (bs.protocol === 'FC' && !bs.channelAOk) ? '#fbbf24' : meta.color;
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let px = x0; px <= w - 10; px += 4) {
        const phase = ((px - x0) / 48) * Math.PI + k * 0.78;
        const amp = (k % 2 === 0 ? 1 : -1) * Math.sin(phase) * 28;
        if (px === x0) ctx.moveTo(px, mid + amp);
        else ctx.lineTo(px, mid + amp);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    const eyeLabel = bs.protocol === 'AS5643'
      ? `S400b 8b/10b Eye · ${bs.loopCuts === 1 ? 'STBY HEALED' : 'LOOP CLOSED'}`
      : bs.protocol === 'FC'
        ? `2GFC 2.125 GBd Eye · ${bs.channelAOk ? 'SW-A' : 'SW-B'}`
        : `${bs.rateGbps || 1} Gbps Eye Diagram · LOCK`;
    ctx.fillText(eyeLabel, w - 8, 15);
  }
}
