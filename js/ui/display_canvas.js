// Strictly Bus-Fed Crew MFD / Vetronics Display Canvas + Signal Freshness Table
// Draws ONLY values received over the simulated buses; stale/missing feeds show amber/red flags.
// Multi-page: the first page per domain is the primary overview; the others show their signals as
// tiles with age; BUS shows each bus's state, controller and scheduler load.

import { BUS_META } from '../core/bus_protocols.js';
import { busCondition, carriedSignals } from '../core/warnings.js';

const PAGES = {
  air: ['FLT', 'ENG', 'FUEL', 'NAV', 'SMS', 'BUS'],
  ground: ['DRIVE', 'ENG', 'WPN', 'NAV', 'PWR', 'BUS'],
  civil: ['CLUSTER', 'ENG', 'BUS'],
};
export function displayPages(domain) {
  return (PAGES[domain] || PAGES.ground).slice();
}

// Signals shown on each secondary page (only those the vehicle carries are drawn).
const PAGE_SIGNALS = {
  ENG: ['rpm', 'torque', 'fuel'],
  FUEL: ['fuel'],
  NAV: ['hdg', 'alt', 'speed', 'datalink'],
  SMS: ['stores', 'flir', 'ase', 'datalink'],
  WPN: ['turret', 'stores', 'flir'],
  PWR: ['rpm', 'fuel'],
};
const PAGE_TITLES = {
  ENG: 'ENGINE', FUEL: 'FUEL', NAV: 'NAVIGATION', SMS: 'STORES MANAGEMENT', WPN: 'WEAPONS', PWR: 'POWER', BUS: 'DATA BUS STATUS',
};

export function renderCrewDisplay(canvas, tableEl, sim, page) {
  if (!sim.config) return;
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const domain = sim.config.pack.domain;
  const pages = displayPages(domain);
  if (!pages.includes(page)) page = pages[0];
  const isAir = domain === 'air';
  const isCivil = domain === 'civil';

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
    page !== pages[0]
      ? `${page} · ${PAGE_TITLES[page]}`
      : isAir
        ? 'CAAS / PRIMARY FLIGHT & SYSTEMS MFD'
        : isCivil
          ? 'IPC INSTRUMENT CLUSTER · GWM BUS-FED'
          : 'VETRONICS CREW STATION · BUS-FED MFD',
    10, 18
  );

  // Count stale signals for caution strip
  const allSigs = Array.from(sim.receivedSignals.keys()).map(k => sim.getSignal(k));
  const staleList = allSigs.filter(s => s.status !== 'OK');
  const pwr = sim.getPowerTelemetry();

  ctx.textAlign = 'right';
  if (staleList.length > 0 || pwr.shedding) {
    ctx.fillStyle = '#ef4444';
    ctx.fillText(`CAUTION: ${staleList.length} STALE${pwr.shedding ? ' · LOAD SHED' : ''}`, w - 10, 18);
  } else {
    ctx.fillStyle = '#22c55e';
    ctx.fillText('ALL BUS FEEDS FRESH', w - 10, 18);
  }

  if (page === 'BUS') drawBusPage(ctx, w, h, sim);
  else if (page === pages[0]) drawPrimaryPage(ctx, sim, isAir, isCivil);
  else drawSignalPage(ctx, w, h, sim, page);

  renderFreshnessTable(tableEl, sim);
}

// One telemetry tile: title, bus badge, value (or STALE / ---) and its age.
function drawTile(ctx, x, y, tw, th, title, sig) {
  const ok = sig.status === 'OK';
  const stale = sig.status === 'STALE';

  ctx.fillStyle = stale ? '#2a1215' : '#0d1728';
  ctx.fillRect(x, y, tw, th);
  ctx.strokeStyle = stale ? '#ef4444' : ok ? '#243a5e' : '#1b2638';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 9.5px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(title, x + 7, y + 14);

  if (sig.protocol && BUS_META[sig.protocol]) {
    ctx.fillStyle = BUS_META[sig.protocol].color;
    ctx.textAlign = 'right';
    ctx.fillText(BUS_META[sig.protocol].short, x + tw - 6, y + 14);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = stale ? '#f87171' : ok ? '#f1f5f9' : '#64748b';
  ctx.font = '700 12.5px ui-monospace, monospace';
  const valStr = stale ? 'STALE' : ok ? sig.formatted : '---';
  ctx.fillText(valStr.slice(0, Math.max(15, Math.floor((tw - 12) / 7.6))), x + 7, y + 34);

  if (sig.ageMs < Infinity) {
    ctx.fillStyle = stale ? '#fca5a5' : '#64748b';
    ctx.font = '500 9px ui-monospace, monospace';
    ctx.fillText(`age ${Math.round(sig.ageMs)}ms`, x + 7, y + 45);
  }
}

function drawPrimaryPage(ctx, sim, isAir, isCivil) {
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
    drawTile(ctx, x, y, tw, th, t.title, t.sig);
  });
}

// Secondary page: a tile per page signal this vehicle carries, value only if received, with its age.
function drawSignalPage(ctx, w, h, sim, page) {
  const carried = carriedSignals(sim);
  const ids = PAGE_SIGNALS[page].filter(id => carried.has(id));
  ctx.textAlign = 'center';
  if (ids.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '700 12px ui-monospace, monospace';
    ctx.fillText(`NO ${PAGE_TITLES[page]} DATA ON THIS VEHICLE'S BUSES`, w / 2, h / 2);
    return;
  }
  const tw = Math.floor((w - 30) / 2);
  const th = 50;
  ids.forEach((id, i) => {
    const x = 10 + (i % 2) * (tw + 10);
    const y = 36 + Math.floor(i / 2) * (th + 8);
    drawTile(ctx, x, y, tw, th, carried.get(id).label.toUpperCase(), sim.getSignal(id));
  });

  // FUEL: a quantity bar, drawn only from a fresh received value
  if (page === 'FUEL') {
    const fuel = sim.getSignal('fuel');
    const y = 106;
    ctx.strokeStyle = '#243a5e';
    ctx.strokeRect(10.5, y + 0.5, w - 21, 22);
    if (fuel.status === 'OK' && Number.isFinite(fuel.value)) {
      const pct = Math.max(0, Math.min(100, fuel.value));
      ctx.fillStyle = pct < 20 ? '#f59e0b' : '#22c55e';
      ctx.fillRect(12, y + 2, (w - 24) * pct / 100, 19);
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillText('FUEL QTY NOT RECEIVED', w / 2, y + 15);
    }
  }

  ctx.fillStyle = '#64748b';
  ctx.font = '500 9.5px ui-monospace, monospace';
  ctx.textAlign = 'left';
  if (page === 'PWR') ctx.fillText('Rail load is modelled, not bus-reported: see Wire & Power.', 10, h - 24);
  ctx.fillText('Drawn only from received frames; age = time since the last one.', 10, h - 10);
}

// BUS page: each bus's state (failover, BC, BUS-OFF...) and its scheduler load, overruns and backlog.
function drawBusPage(ctx, w, h, sim) {
  const buses = Array.from(sim.busState.values());
  const rowH = Math.min(30, Math.floor((h - 32) / Math.max(1, buses.length)));
  buses.forEach((bs, i) => {
    const y = 30 + i * rowH;
    const c = busCondition(bs);
    const t = sim.getBusTiming(bs.id) || { lastLoadPct: 0, peakLoadPct: 0, overruns: 0, spareQueued: 0 };
    const meta = BUS_META[bs.protocol] || { color: '#94a3b8', short: bs.protocol };
    const bcName = (id) => { const n = sim.nodeState.get(id); return n?.short || n?.name || id; };

    let state = 'OK';
    let col = '#4ade80';
    if (c.failed) {
      col = '#ef4444';
      state = bs.canMode === 'BUS-OFF' ? 'FAILED · BUS-OFF' : bs.protocol === 'AS5643' ? 'FAILED · LOOP SPLIT' : 'FAILED · A+B LOST';
    } else if (c.silent) {
      col = '#ef4444'; state = 'SILENT · NO BC';
    } else if (c.onBackup || c.backupBc) {
      col = '#fbbf24';
      state = [c.onBackup ? `ON BACKUP (${bs.activeChannel})` : '', c.backupBc ? 'BACKUP BC' : ''].filter(Boolean).join(' · ');
    } else if (bs.canMode && bs.canMode !== 'ERROR-ACTIVE') {
      col = '#fbbf24'; state = bs.canMode;
    }

    ctx.textAlign = 'left';
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.fillStyle = meta.color;
    ctx.fillText(meta.short, 10, y + 10);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 9.5px ui-monospace, monospace';
    ctx.fillText(bs.name.slice(0, 30), 58, y + 10);
    ctx.textAlign = 'right';
    ctx.fillStyle = col;
    ctx.font = '700 9.5px ui-monospace, monospace';
    ctx.fillText(state, w - 10, y + 10);

    // load bar (last closed frame / window) with peak tick
    const bx = 58;
    const bw = 150;
    const by = y + 14;
    const load = Math.min(100, t.lastLoadPct || 0);
    ctx.fillStyle = '#0d1728';
    ctx.fillRect(bx, by, bw, 7);
    ctx.fillStyle = load > 90 ? '#ef4444' : load > 70 ? '#f59e0b' : meta.color;
    ctx.fillRect(bx, by, bw * load / 100, 7);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(bx + bw * Math.min(100, t.peakLoadPct || 0) / 100 - 1, by - 1, 2, 9);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 9px ui-monospace, monospace';
    const bc = bs.bcNode ? ` · BC ${bs.activeBc ? bcName(bs.activeBc) : 'NONE'}` : '';
    ctx.fillText(`${(t.lastLoadPct || 0).toFixed(0)}% pk ${(t.peakLoadPct || 0).toFixed(0)}% · ovr ${t.overruns}${t.spareQueued ? ` · q ${t.spareQueued}` : ''}${bc}`, bx + bw + 8, by + 7);
  });
}

// Signal Freshness Table below the MFD
function renderFreshnessTable(tableEl, sim) {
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
