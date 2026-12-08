// Strictly Bus-Fed Crew MFD / Vetronics Display Canvas + Signal Freshness Table
// Draws ONLY values received over the simulated buses; stale/missing feeds show amber/red flags.

import { BUS_META } from '../core/bus_protocols.js';

export function renderCrewDisplay(canvas, tableEl, sim) {
  if (!sim.config) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const isAir = sim.config.pack.domain === 'air';
  const isCivil = sim.config.pack.domain === 'civil';

  // Background MFD bezel
  ctx.fillStyle = '#070d18';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#1e304c';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  // Header strip
  ctx.fillStyle = '#0f1c31';
  ctx.fillRect(2, 2, w - 4, 24);
  ctx.fillStyle = '#93c5fd';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    isAir
      ? 'CAAS / PRIMARY FLIGHT & SYSTEMS MFD'
      : isCivil
        ? 'IPC INSTRUMENT CLUSTER · GWM BUS-FED'
        : 'VETRONICS CREW STATION · BUS-FED MFD',
    10, 18
  );

  // Collect bus-fed signals
  const sigSpeed = sim.getSignal('speed');
  const sigAlt = sim.getSignal('alt');
  const sigHdg = sim.getSignal('hdg');
  const sigRpm = sim.getSignal('rpm');
  const sigTrq = sim.getSignal('torque');
  const sigFuel = sim.getSignal('fuel');
  const sigTurret = sim.getSignal('turret');
  const sigFlir = sim.getSignal('flir');
  const sigStores = sim.getSignal('stores');
  const sigDatalink = sim.getSignal('datalink');
  const pwr = sim.getPowerTelemetry();

  // Count stale signals for caution strip
  const allSigs = Array.from(sim.receivedSignals.keys()).map(k => sim.getSignal(k));
  const staleList = allSigs.filter(s => s.status !== 'OK');

  ctx.textAlign = 'right';
  if (staleList.length > 0 || pwr.shedding) {
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`CAUTION: ${staleList.length} STALE${pwr.shedding ? ' · LOAD SHED' : ''}`, w - 10, 18);
  } else {
    ctx.fillStyle = '#22c55e';
    ctx.fillText('ALL BUS FEEDS FRESH', w - 10, 18);
  }

  // Left Primary Instrument (Horizon for Air, Turret/Steering Rose for Ground/Civil)
  const cx = 112;
  const cy = 118;
  const rad = 68;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.clip();

  if (isAir) {
    const attOk = sim.getSignal('attitude').status !== 'STALE';
    const pitchPx = attOk ? (sim.plant.pitch || 0) * 2.2 : 0;
    const rollRad = attOk ? -(sim.plant.roll || 0) * Math.PI / 180 : 0;
    ctx.translate(cx, cy);
    ctx.rotate(rollRad);
    ctx.fillStyle = attOk ? '#13375e' : '#24181c';
    ctx.fillRect(-100, -100, 200, 100 + pitchPx);
    ctx.fillStyle = attOk ? '#3b2b1d' : '#1b1417';
    ctx.fillRect(-100, pitchPx, 200, 100 - pitchPx);
    ctx.strokeStyle = attOk ? '#38bdf8' : '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-90, pitchPx);
    ctx.lineTo(90, pitchPx);
    ctx.stroke();
    ctx.restore();

    // Aircraft reference symbol
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 8, cy); ctx.lineTo(cx - 8, cy + 6);
    ctx.moveTo(cx + 26, cy); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx + 8, cy + 6);
    ctx.stroke();

    if (!attOk) {
      ctx.fillStyle = '#ef4444';
      ctx.font = '700 13px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ATT STALE', cx, cy - 10);
    }
  } else {
    // Ground Hull + Turret / Steering Vector Rose
    ctx.fillStyle = '#0c1626';
    ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 1;
    for (const r of [24, 46]) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    // Hull silhouette
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 14, cy - 22, 28, 44);
    // Turret / steering vector fed strictly by bus signal
    const tOk = sigTurret.status === 'OK';
    const azRad = ((tOk ? (sigTurret.value || 0) : 0) - 90) * Math.PI / 180;
    ctx.strokeStyle = tOk ? '#f59e0b' : '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(azRad) * 52, cy + Math.sin(azRad) * 52);
    ctx.stroke();
    ctx.fillStyle = tOk ? '#f59e0b' : '#ef4444';
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (!tOk && sigTurret.status === 'STALE') {
      ctx.fillStyle = '#ef4444';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(isCivil ? 'GWM U0100' : 'FCS STALE', cx, cy + 28);
    }
  }

  // Outer ring & Heading readout
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = sigHdg.status === 'OK' ? '#e2e8f0' : '#ef4444';
  ctx.font = '700 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`HDG ${sigHdg.status === 'OK' ? sigHdg.formatted : 'STALE'}`, cx, cy + rad + 16);

  // Right Telemetry Tiles (2×3 compact readouts strictly from received bus signals)
  const tiles = isAir
    ? [
        { title: 'AIRSPEED', sig: sigSpeed },
        { title: 'ALTITUDE', sig: sigAlt },
        { title: 'TORQUE', sig: sigTrq },
        { title: 'ROTOR / N2', sig: sigRpm },
        { title: 'FUEL', sig: sigFuel },
        { title: 'SENSORS', sig: sigFlir },
      ]
    : isCivil
      ? [
          { title: 'SPEED', sig: sigSpeed },
          { title: 'RPM', sig: sigRpm },
          { title: 'STEERING', sig: sigTurret },
          { title: 'FUEL', sig: sigFuel },
          { title: 'BODY / 4×4', sig: sigDatalink },
          { title: 'ADAS', sig: sigFlir },
        ]
      : [
          { title: 'SPEED', sig: sigSpeed },
          { title: 'RPM', sig: sigRpm },
          { title: 'TURRET', sig: sigTurret },
          { title: 'FUEL', sig: sigFuel },
          { title: 'STORES', sig: sigStores.status !== 'MISSING' ? sigStores : sigDatalink },
          { title: 'FLIR', sig: sigFlir },
        ];

  const tx0 = 200;
  const tw = 114;
  const th = 50;
  tiles.forEach((t, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = tx0 + col * (tw + 8);
    const y = 38 + row * (th + 8);
    const ok = t.sig.status === 'OK';
    const stale = t.sig.status === 'STALE';

    ctx.fillStyle = stale ? '#2a1215' : '#0d1728';
    ctx.fillRect(x, y, tw, th);
    ctx.strokeStyle = stale ? '#ef4444' : ok ? '#243a5e' : '#1b2638';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(t.title, x + 7, y + 14);

    if (t.sig.protocol && BUS_META[t.sig.protocol]) {
      ctx.fillStyle = BUS_META[t.sig.protocol].color;
      ctx.textAlign = 'right';
      ctx.fillText(BUS_META[t.sig.protocol].short, x + tw - 6, y + 14);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = stale ? '#f87171' : ok ? '#f1f5f9' : '#64748b';
    ctx.font = '700 12.5px ui-monospace, monospace';
    const valStr = stale ? 'STALE' : ok ? t.sig.formatted : '---';
    ctx.fillText(valStr.slice(0, 15), x + 7, y + 34);

    if (t.sig.ageMs < Infinity) {
      ctx.fillStyle = stale ? '#fca5a5' : '#64748b';
      ctx.font = '500 9px ui-monospace, monospace';
      ctx.fillText(`age ${Math.round(t.sig.ageMs)}ms`, x + 7, y + 45);
    }
  });

  // Render Freshness Table below MFD
  const rows = Array.from(sim.receivedSignals.keys()).map(k => sim.getSignal(k));
  tableEl.innerHTML = rows.length === 0
    ? '<tr><td colspan="5" class="muted">Waiting for bus traffic…</td></tr>'
    : rows.map(r => {
        const meta = BUS_META[r.protocol] || { color: '#94a3b8', short: r.protocol };
        const stCls = r.status === 'OK' ? 'ok' : 'err';
        return `<tr class="${r.status !== 'OK' ? 'err' : ''}">
          <td><b>${r.label}</b></td>
          <td><span class="badge" style="border-color:${meta.color};color:${meta.color}">${meta.short}${r.channel && (r.protocol === '1553B' || r.protocol === '1760E') ? '-' + r.channel : ''}</span></td>
          <td class="mono">${r.formatted}</td>
          <td class="mono">${Math.round(r.ageMs)} ms</td>
          <td><span class="st ${stCls}">${r.status}</span></td>
        </tr>`;
      }).join('');
}
