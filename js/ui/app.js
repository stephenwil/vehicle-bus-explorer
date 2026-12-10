// Vehicle Bus Explorer — Common Viewing App Controller
// Unifies all 12 vehicle packs (9 military + Eurofighter Typhoon + F-35 + Ford Ranger)
// in one shared 3D + 10-protocol simulation shell.

import { BUS_META, PROV_META } from '../core/bus_protocols.js';
import { BusSimEngine } from '../core/sim_engine.js';
import { getVehiclePack, listVehiclePacks } from '../vehicles/index.js';
import { BusViewport3D } from '../scene/viewport.js';
import { renderCrewDisplay, displayPages } from './display_canvas.js';
import { computeWarnings } from '../core/warnings.js';
import { renderFrameDecoder, resetDecoderFlip } from './decoder_view.js';
import { renderWireAndTiming, scopeZoom, scopePan } from './wire_scope.js';
import { resolveSelect } from '../core/scenario_runner.js';

const $ = (id) => document.getElementById(id);

const sim = new BusSimEngine();
const packs = listVehiclePacks();
const qs = new URLSearchParams(location.search);

let currentPackId = qs.get('vehicle') && packs.some(p => p.id === qs.get('vehicle')) ? qs.get('vehicle') : 'uh60';
let currentVariantId = qs.get('variant') || null;
let activeTab = 'display';
let mfdPage = null;   // current MFD page; falls back to the domain's primary page when not offered
let selectedNodeId = null;
let selectedBusId = null;
let logFilterProto = 'ALL';
let logFilterErr = false;

// Active scenario state
let activeScenario = null;
let scenarioStepIdx = 0;
let stepSelectDone = true;   // false while the step's `select` still has to find a frame
let stepTab = null;          // tab the step left active; `select` stops retrying once the user moves elsewhere

// ── 3D Viewport ──────────────────────────────────────────────────────────────
const viewport = new BusViewport3D($('glCanvas'), $('labelLayer'), (nodeId) => {
  selectedNodeId = nodeId;
  showTab('inspector');
  renderInspector();
});

window.addEventListener('resize', () => viewport.resize());

// ── Vehicle & Variant Selectors ──────────────────────────────────────────────
function populateVehicleSelect() {
  const air = packs.filter(p => p.domain === 'air');
  const ground = packs.filter(p => p.domain === 'ground');
  const civil = packs.filter(p => p.domain === 'civil');
  $('selVehicle').innerHTML = `
    <optgroup label="Air Platforms (${air.length})">
      ${air.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
    </optgroup>
    <optgroup label="Ground Military Platforms (${ground.length})">
      ${ground.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
    </optgroup>
    ${civil.length ? `<optgroup label="Civil / Commercial (${civil.length})">
      ${civil.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
    </optgroup>` : ''}
  `;
  $('selVehicle').value = currentPackId;
}

function populateVariantSelect(pack) {
  $('selVariant').innerHTML = pack.variants.map(v => `<option value="${v.id}">${v.name}</option>`).join('');
  if (!currentVariantId || !pack.variants.some(v => v.id === currentVariantId)) {
    currentVariantId = pack.variants[0].id;
  }
  $('selVariant').value = currentVariantId;
}

function setSimulationPaused(paused) {
  sim.paused = paused;
  $('btnPause').textContent = sim.paused ? '▶ Run' : '❚❚ Pause';
  $('btnPause').classList.toggle('on', sim.paused);
}

const appHandle = {
  selectVariant(variantId) {
    currentVariantId = variantId;
    loadActiveVehicle(false);
  },
  showTab(tab) {
    showTab(tab);
  },
  setPaused(paused) {
    setSimulationPaused(paused);
  },
};

// Test hook (used by tests/ui_smoke.mjs)
window.__vbe = { sim, app: appHandle, viewport, startScenario: (sid) => startScenario(sid) };

function loadActiveVehicle(resetScenario = true) {
  if (resetScenario) stopScenario();
  const pack = getVehiclePack(currentPackId);
  populateVariantSelect(pack);

  sim.loadVehicle(pack, currentVariantId);
  setSimulationPaused(false);   // R11: a scenario may have paused the sim; every vehicle/variant load runs it again
  viewport.loadConfig(sim.config);
  $('btnStores').hidden = !viewport.hasStores();
  viewport.resize();

  selectedNodeId = sim.config.nodes[0]?.id || null;
  selectedBusId = sim.config.buses[0]?.id || null;
  viewport.setSelectedNode(selectedNodeId);

  // Header subtitle & URL sync
  $('subTitle').textContent = `${sim.config.variant.role} · ${sim.config.buses.length} live buses · ${sim.config.nodes.length} LRUs · ${sim.config.power.standard}`;
  const u = new URLSearchParams(location.search);
  u.set('vehicle', currentPackId);
  u.set('variant', currentVariantId);
  history.replaceState(null, '', '?' + u.toString());

  buildLegend();
  renderControls();
  renderFaults();
  renderScenarios();
  renderInspector();
  renderBusLog(true);
  renderDecoder();
  renderWire();
  if (!displayPages(sim.config.pack.domain).includes(mfdPage)) mfdPage = displayPages(sim.config.pack.domain)[0];
  renderMfdPages();
  renderDisplay();
}

// ── Bus-Fed MFD, Page Keys & Caution/Warning Panel ───────────────────────────
function renderMfdPages() {
  $('mfdPages').innerHTML = displayPages(sim.config.pack.domain)
    .map(pg => `<button type="button" data-page="${pg}" class="${pg === mfdPage ? 'on' : ''}">${pg}</button>`).join('');
  $('mfdPages').querySelectorAll('button[data-page]').forEach(btn => {
    btn.onclick = () => { mfdPage = btn.dataset.page; renderMfdPages(); renderDisplay(); };
  });
}

const escAttr = (t) => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
let lastCwHtml = '';
function renderWarnings() {
  const list = computeWarnings(sim);
  const html = list.length === 0
    ? '<div class="cw-none">NO ACTIVE CAUTIONS OR WARNINGS</div>'
    : list.map(w => `<div class="cw cw-${w.level}" title="${w.level} · source: ${escAttr(w.source)}">${escAttr(w.level)}: ${escAttr(w.text)}</div>`).join('');
  if (html !== lastCwHtml) { $('cwPanel').innerHTML = html; lastCwHtml = html; }   // stable DOM keeps hover tooltips
}

function renderDisplay() {
  renderCrewDisplay($('mfdCanvas'), $('freshBody'), sim, mfdPage);
  renderWarnings();
}

// ── Bus Legend (Interactive 3D Layer Toggles) ────────────────────────────────
function buildLegend() {
  const activeProtos = [...new Set(sim.config.buses.map(b => b.protocol))];
  $('busLegend').innerHTML = activeProtos.map(p => {
    const m = BUS_META[p];
    const hidden = viewport.hiddenProtocols.has(p);
    return `<button class="lg ${hidden ? 'off' : ''}" data-proto="${p}" type="button" title="${m.medium}">
      <i style="background:${m.color}"></i>${m.short} <span>${m.rateLabel}</span>
    </button>`;
  }).join('');

  $('busLegend').querySelectorAll('.lg').forEach(btn => {
    btn.onclick = () => {
      const p = btn.dataset.proto;
      const nowHidden = !btn.classList.contains('off');
      btn.classList.toggle('off', nowHidden);
      viewport.setProtocolVisible(p, !nowHidden);
    };
  });
}

// ── Tabs ─────────────────────────────────────────────────────────────────────
function showTab(tab) {
  activeTab = tab;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'pane-' + tab));
  if (tab === 'log') renderBusLog(true);
  if (tab === 'decoder') renderDecoder();
  if (tab === 'wire') renderWire();
  if (tab === 'inspector') renderInspector();
  if (tab === 'display') renderDisplay();
}

document.querySelectorAll('#tabs button').forEach(b => {
  b.onclick = () => showTab(b.dataset.tab);
});

// ── Controls Pane ────────────────────────────────────────────────────────────
// ── Stick / Drive Pad (2-D control feeding the same setControl path as the sliders) ──
function padSpec() {
  const air = sim.config.pack.domain === 'air';
  const [xk, yk] = air ? ['roll', 'pitch'] : ['steer', 'throttle'];
  const defs = sim.config.pack.controls;
  const xd = defs.find(d => d.key === xk), yd = defs.find(d => d.key === yk);
  return xd && yd ? { air, xk, yk, xd, yd } : null;
}
function padHtml() {
  const sp = padSpec();
  if (!sp) return '';
  const label = sp.air ? `Cyclic stick: roll (x) and pitch (y). Arrow keys step 2, Space recentres.`
    : `Drive pad: steering (x) and throttle (y). Arrow keys step 2.`;
  return `<div class="card"><h3>${sp.air ? 'Stick' : 'Drive Pad'}</h3>
    <div id="stickPad" tabindex="0" role="application" aria-label="${label}" title="${label}"><i class="pad-h"></i><i class="pad-v"></i><b id="stickDot"></b></div>
    <p class="note" id="stickRead"></p></div>`;
}
function syncPad() {
  const sp = padSpec(), dot = $('stickDot');
  if (!sp || !dot) return;
  const x = sim.plant[sp.xk] ?? 0, y = sim.plant[sp.yk] ?? 0;
  dot.style.left = ((x - sp.xd.min) / (sp.xd.max - sp.xd.min) * 100) + '%';
  dot.style.top = ((1 - (y - sp.yd.min) / (sp.yd.max - sp.yd.min)) * 100) + '%';
  $('stickRead').textContent = `${sp.xk} ${Math.round(x)}${sp.xd.unit || ''} · ${sp.yk} ${Math.round(y)}${sp.yd.unit || ''}`;
}
function setPadAxis(key, v) {
  const d = sim.config.pack.controls.find(c => c.key === key);
  v = Math.min(d.max, Math.max(d.min, Math.round(v)));
  sim.setControl(key, v);
  const inp = $('pane-controls').querySelector(`input[data-ckey="${key}"]`);
  if (inp) inp.value = v;
  const out = $('out-' + key);
  if (out) out.textContent = `${v}${d.unit || ''}`;
}
function wirePad() {
  const sp = padSpec(), pad = $('stickPad');
  if (!sp || !pad) return;
  const fromPointer = (e) => {
    const r = pad.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setPadAxis(sp.xk, sp.xd.min + fx * (sp.xd.max - sp.xd.min));
    setPadAxis(sp.yk, sp.yd.min + (1 - fy) * (sp.yd.max - sp.yd.min));
    syncPad();
  };
  pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); pad.focus(); fromPointer(e); };
  pad.onpointermove = (e) => { if (pad.hasPointerCapture(e.pointerId)) fromPointer(e); };
  pad.onkeydown = (e) => {
    const step = { ArrowLeft: [sp.xk, -2], ArrowRight: [sp.xk, 2], ArrowUp: [sp.yk, 2], ArrowDown: [sp.yk, -2] }[e.key];
    if (step) setPadAxis(step[0], (sim.plant[step[0]] ?? 0) + step[1]);
    else if (e.key === ' ' && sp.air) { setPadAxis(sp.xk, 0); setPadAxis(sp.yk, 0); }
    else return;
    e.preventDefault();
    syncPad();
  };
  syncPad();
}

function renderControls() {
  const c = sim.config;
  const provBadges = Object.values(PROV_META).map(p => `<span class="pill" style="color:${p.css};border-color:${p.css}" title="${p.long}">${p.label}</span>`).join('');
  let html = `
    <div class="card">
      <h3>Active Platform & Variant Delta</h3>
      <div class="kv">
        <span>Platform</span><span>${c.pack.name} (${c.pack.category})</span>
        <span>Variant</span><span><b>${c.variant.name}</b></span>
        <span>Architecture</span><span>${c.pack.architecture}</span>
        <span>Power Rail</span><span>${c.power.standard} · ${c.power.capacity} ${c.power.unit}</span>
      </div>
      <div class="delta-box">${c.variant.deltaNote}</div>
      <div class="dl-row">${c.pack.datalinks.map(d => `<span class="dl-chip">${d}</span>`).join('')}</div>
    </div>
    ${padHtml()}
    <div class="card">
      <h3>Live Vehicle Controls (Feeds Layer 1–3 Buses)</h3>
      <div class="ctrl-list">
  `;

  for (const ctrl of c.pack.controls) {
    if (ctrl.type === 'range') {
      const val = sim.plant[ctrl.key] ?? 0;
      html += `<label class="ctrl-range">
        <span>${ctrl.label}</span>
        <input type="range" data-ckey="${ctrl.key}" min="${ctrl.min}" max="${ctrl.max}" step="${ctrl.step}" value="${val}">
        <output id="out-${ctrl.key}">${val}${ctrl.unit || ''}</output>
      </label>`;
    } else if (ctrl.type === 'toggle') {
      const on = !!sim.plant[ctrl.key];
      html += `<button class="b ctrl-tog ${on ? 'on' : ''}" data-tkey="${ctrl.key}" type="button">${ctrl.label}: <b>${on ? 'ON' : 'OFF'}</b></button>`;
    }
  }

  html += `</div></div>
    <div class="card">
      <h3>Provenance Key (Matches Typhoon / F-35 / Ranger)</h3>
      <div>${provBadges}</div>
      <p class="note" style="margin-top:6px">Wire protocols (1553B odd parity, ARINC 429 SSM/parity, ISO 11898 CAN CRC-15 & bit stuffing, 1760E Word 31 checkword, IEEE 802.3 CRC-32) follow published standards; ICD message IDs and schedules are illustrative for engineering exploration.</p>
    </div>`;

  $('pane-controls').innerHTML = html;

  $('pane-controls').querySelectorAll('input[data-ckey]').forEach(inp => {
    inp.oninput = () => {
      const k = inp.dataset.ckey;
      const v = Number(inp.value);
      sim.setControl(k, v);
      syncPad();
      const cDef = sim.config.pack.controls.find(x => x.key === k);
      const out = $('out-' + k);
      if (out) out.textContent = `${v}${cDef?.unit || ''}`;
    };
  });
  wirePad();
  $('pane-controls').querySelectorAll('button[data-tkey]').forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.tkey;
      const nv = !sim.plant[k];
      sim.setControl(k, nv);
      btn.classList.toggle('on', nv);
      btn.querySelector('b').textContent = nv ? 'ON' : 'OFF';
    };
  });
}

// ── Bus Log Pane ─────────────────────────────────────────────────────────────
function renderBusLog(force = false) {
  if (!force && activeTab !== 'log') return;
  const rows = sim.log.filter(f => {
    if (logFilterErr && f.ok) return false;
    if (logFilterProto !== 'ALL' && f.protocol !== logFilterProto) return false;
    return true;
  }).slice(0, 75);

  $('logBody').innerHTML = rows.map(f => {
    if (f.isSystem) {
      return `<tr class="ev">
        <td class="mono">${f.ts.toFixed(3)}</td>
        <td><span class="badge" style="border-color:#f59e0b;color:#f59e0b">${f.tag}</span></td>
        <td colspan="4">${f.summary}</td>
      </tr>`;
    }
    const m = BUS_META[f.protocol] || { color: '#94a3b8', short: f.protocol };
    const cls = f.isError ? 'err' : f.isFailover ? 'warn-row' : (sim.selectedFrame?.seq === f.seq ? 'hl' : '');
    return `<tr class="${cls}" data-seq="${f.seq}">
      <td class="mono">${f.ts.toFixed(3)}</td>
      <td><span class="badge" style="border-color:${m.color};color:${m.color}">${m.short}${f.isFailover ? '·B' : ''}</span></td>
      <td class="mono">${f.src}→${(f.dst[0] || 'ALL')}</td>
      <td class="mono">${f.headerLabel}</td>
      <td class="d">${f.summary}</td>
      <td><button class="dec-btn" data-dec="${f.seq}" type="button">Decode</button> <button class="dec-btn" data-scope="${f.seq}" type="button">Scope</button></td>
    </tr>`;
  }).join('');

  $('logBody').querySelectorAll('button[data-scope]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const found = sim.log.find(x => x.seq === Number(btn.dataset.scope));
      if (found) {
        sim.selectedFrame = found;
        selectedBusId = found.busId;
        showTab('wire');
      }
    };
  });
  $('logBody').querySelectorAll('button[data-dec]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const seq = Number(btn.dataset.dec);
      const found = sim.log.find(x => x.seq === seq);
      if (found) {
        sim.selectedFrame = found;
        resetDecoderFlip();
        showTab('decoder');
      }
    };
  });
}

const scopeCtl = { scopeZoomIn: () => scopeZoom(2), scopeZoomOut: () => scopeZoom(0.5), scopeLeft: () => scopePan(-0.5), scopeRight: () => scopePan(0.5) };
for (const [id, fn] of Object.entries(scopeCtl)) $(id).onclick = () => { fn(); renderWire(); };

// ── Decoder Pane ─────────────────────────────────────────────────────────────
function renderDecoder() {
  renderFrameDecoder($('decoderBox'), sim.selectedFrame, renderDecoder);
}

// ── Wire & Timing Pane ───────────────────────────────────────────────────────
function renderWire() {
  renderWireAndTiming($('wireBusList'), $('timelineCanvas'), $('scopeCanvas'), $('logicCanvas'), $('powerBox'), sim, selectedBusId, (busId) => {
    selectedBusId = busId;
    renderWire();
  }, (frame) => {
    sim.selectedFrame = frame;
    selectedBusId = frame.busId;
    renderWire();
  });
}

// ── Inspector Pane (Selected LRU) ────────────────────────────────────────────
function renderInspector() {
  const ns = sim.nodeState.get(selectedNodeId) || sim.nodeState.values().next().value;
  if (!ns) return;
  const prov = PROV_META[ns.prov || 'pub'];
  const pBus = sim.busState.get(ns.primaryBus);
  const statusStr = !ns.powered ? 'POWERED OFF' : ns.shed ? 'LOAD-SHED (PWR)' : ns.isolated ? 'ISOLATED (BABBLER)' : 'NOMINAL';
  const stCls = (!ns.powered || ns.shed || ns.isolated) ? 'err' : 'ok';

  const rxList = Array.from(ns.rxSignals.values());
  const nodePills = sim.config.nodes.map(n =>
    `<button class="b ${n.id === ns.id ? 'on' : ''}" data-nid="${n.id}" type="button">${n.short || n.id}</button>`
  ).join('');

  $('pane-inspector').innerHTML = `
    <div class="card">
      <h3>Select LRU / ECU Node</h3>
      <div class="pill-wrap">${nodePills}</div>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <h3 style="margin:0">${ns.name}</h3>
        <span class="st ${stCls}">${statusStr}</span>
      </div>
      <div style="margin-bottom:6px">
        <span class="pill" style="color:${prov.css};border-color:${prov.css}">${prov.label}</span>
        <span class="pill" style="color:#94a3b8;border-color:#334155">LAYER ${ns.layer}</span>
        ${ns.rt !== undefined ? `<span class="pill" style="color:#f59e0b;border-color:#f59e0b">1553 RT ${ns.rt}</span>` : ''}
        ${ns.sa !== undefined ? `<span class="pill" style="color:#22c55e;border-color:#22c55e">J1939 SA 0x${ns.sa.toString(16).toUpperCase().padStart(2, '0')}</span>` : ''}
      </div>
      <p class="note">${ns.role}</p>
      <div class="kv" style="margin-top:8px">
        <span>Primary Bus</span><span>${pBus ? pBus.name : ns.primaryBus}</span>
        <span>Power Draw</span><span>${ns.powerDraw || 0} ${sim.config.power.unit}</span>
        <span>Counters (TX / RX / ERR)</span><span>${ns.txCount} / ${ns.rxCount} / ${ns.errCount}</span>
      </div>
      <div style="display:flex;gap:6px;margin-top:10px">
        <button id="btnNodePwr" class="b ${!ns.powered ? 'err-btn' : ''}" type="button">${ns.powered ? '⚡ Power Off Node' : '🔌 Restore Node Power'}</button>
      </div>
    </div>
    <div class="card">
      <h3>Live Signals Received by ${ns.short || ns.id}</h3>
      <table class="t">
        <thead><tr><th>Signal</th><th>Bus</th><th>Value</th><th>Age</th></tr></thead>
        <tbody>
          ${rxList.length ? rxList.map(r => {
            const age = Math.max(0, (sim.simTime - r.ts) * 1000);
            const stale = age > r.staleMs;
            return `<tr class="${stale ? 'err' : ''}"><td>${r.label}</td><td>${r.protocol}</td><td class="mono">${r.formatted}</td><td class="mono">${Math.round(age)}ms</td></tr>`;
          }).join('') : '<tr><td colspan="4" class="muted">Originator / controller node (TX primary)</td></tr>'}
        </tbody>
      </table>
    </div>
  `;

  $('pane-inspector').querySelectorAll('button[data-nid]').forEach(b => {
    b.onclick = () => {
      selectedNodeId = b.dataset.nid;
      viewport.setSelectedNode(selectedNodeId);
      renderInspector();
    };
  });
  const pwrBtn = $('btnNodePwr');
  if (pwrBtn) {
    pwrBtn.onclick = () => {
      sim.toggleFault(`power_off:${ns.id}`);
      renderInspector();
      renderFaults();
    };
  }
}

// ── Faults & Scenarios Panes ─────────────────────────────────────────────────
// Collapsible sections: Vehicle (pack faults), then one per bus, then Nodes. Open state survives re-renders.
const openFaultGroups = new Set(['Vehicle']);
function renderFaults() {
  const groups = new Map();
  for (const f of sim.config.faults) {
    const g = f.group || 'Vehicle';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(f);
  }
  $('faultGrid').innerHTML = Array.from(groups, ([g, list]) => {
    const nOn = list.filter(f => sim.activeFaults.has(f.id)).length;
    return `<details class="fault-sec" data-group="${g}" ${openFaultGroups.has(g) ? 'open' : ''}>
      <summary>${g} <small>${list.length} fault${list.length === 1 ? '' : 's'}${nOn ? ` · <span class="ovr">${nOn} active</span>` : ''}</small></summary>
      <div class="fault-sec-grid">${list.map(f => {
        const on = sim.activeFaults.has(f.id);
        return `<button class="b fault-btn ${on ? 'err-btn' : ''}" data-fid="${f.id}" type="button">
        <b>${on ? '● ' : ''}${f.label}</b>
        <small>${f.cat} · ${f.effect}</small>
      </button>`;
      }).join('')}</div>
    </details>`;
  }).join('');

  $('faultGrid').querySelectorAll('details.fault-sec').forEach(d => {
    d.ontoggle = () => { if (d.open) openFaultGroups.add(d.dataset.group); else openFaultGroups.delete(d.dataset.group); };
  });
  $('faultGrid').querySelectorAll('button[data-fid]').forEach(btn => {
    btn.onclick = () => {
      sim.toggleFault(btn.dataset.fid);
      renderFaults();
      renderWire();
      renderInspector();
    };
  });
}

function renderScenarios() {
  $('scenarioList').innerHTML = sim.config.scenarios.map(sc => `
    <button class="b scen-btn ${activeScenario?.id === sc.id ? 'on' : ''}" data-sid="${sc.id}" type="button">
      <b>▶ ${sc.name}</b>
      <small>${sc.summary}</small>
    </button>
  `).join('');

  $('scenarioList').querySelectorAll('button[data-sid]').forEach(btn => {
    btn.onclick = () => startScenario(btn.dataset.sid);
  });
}

function startScenario(sid) {
  const sc = sim.config.scenarios.find(s => s.id === sid);
  if (!sc) return;
  activeScenario = sc;
  scenarioStepIdx = 0;
  applyScenarioStep();
  renderScenarios();
}

function applyScenarioStep() {
  if (!activeScenario) return;
  const step = activeScenario.steps[scenarioStepIdx];
  if (!step) { stopScenario(); return; }
  if (step.action) step.action(sim, appHandle);
  // Focus after the action: a variant switch inside it rebuilds the scene and clears any earlier focus.
  viewport.focus(step.focus || null);
  if (step.camera) viewport.setCameraPreset(step.camera);
  stepSelectDone = !step.select;
  if (step.tab) showTab(step.tab);
  stepTab = activeTab;
  pollScenario();
  renderFaults();
  renderControls();

  const bar = $('scenBanner');
  bar.style.display = 'flex';
  $('scenTitle').textContent = `${activeScenario.name} — Step ${scenarioStepIdx + 1}/${activeScenario.steps.length}: ${step.title}`;
  $('scenText').textContent = step.text;
  $('scenEvidence').textContent = step.evidence || '';
  $('scenEvidence').hidden = !step.evidence;
  $('btnScenNext').textContent = scenarioStepIdx + 1 >= activeScenario.steps.length ? 'Finish ✓' : 'Next Step →';
}

// Polled every UI tick: enables Next once waitFor holds, and applies `select` / `scope` (after the wait, once a frame matches).
function pollScenario() {
  if (!activeScenario) return;
  const step = activeScenario.steps[scenarioStepIdx];
  if (!step) return;
  const waiting = !!step.waitFor && !step.waitFor(sim);
  $('btnScenNext').disabled = waiting;
  const wt = $('scenWait');
  wt.hidden = !waiting;
  if (waiting) wt.textContent = step.waitText || 'Waiting for the simulation…';
  if (waiting || stepSelectDone) return;
  if (activeTab !== stepTab) { stepSelectDone = true; return; }   // the user moved on: never yank them back
  const frame = resolveSelect(sim, step.select);
  if (!frame) return;
  stepSelectDone = true;
  sim.selectedFrame = frame;
  resetDecoderFlip();
  if (step.scope) {
    selectedBusId = frame.busId;
    showTab('wire');   // same path as the Bus Log Scope button
  } else if (activeTab === 'decoder') renderDecoder();
}

function stopScenario() {
  activeScenario = null;
  scenarioStepIdx = 0;
  stepSelectDone = true;
  setSimulationPaused(false);   // R11: leaving a scenario always leaves the sim running
  viewport.focus(null);
  $('scenBanner').style.display = 'none';
  $('btnScenNext').disabled = false;
  if (sim.config) renderScenarios();
}

// ── Top Toolbar Wiring ───────────────────────────────────────────────────────
$('selVehicle').onchange = (e) => { currentPackId = e.target.value; currentVariantId = null; loadActiveVehicle(true); };
$('selVariant').onchange = (e) => { currentVariantId = e.target.value; loadActiveVehicle(true); };
$('selDil').onchange = (e) => { sim.timeDilation = Number(e.target.value); };
$('btnPause').onclick = () => {
  setSimulationPaused(!sim.paused);
};
$('btnStep').onclick = () => {
  if (!sim.paused) setSimulationPaused(true);
  sim.stepOneFrame();
  renderBusLog(true);
  renderDisplay();
  renderWire();
};
$('btnXray').onclick = () => {
  viewport.setXray(!viewport.xray);
  $('btnXray').classList.toggle('on', viewport.xray);
};
$('btnLabels').onclick = () => {
  viewport.showLabels = !viewport.showLabels;
  $('btnLabels').classList.toggle('on', viewport.showLabels);
};
$('btnStores').onclick = () => {
  viewport.setStoresVisible(!viewport.showStores);
  $('btnStores').classList.toggle('on', viewport.showStores);
};
$('btnSpin').onclick = () => {
  viewport.autoSpin = !viewport.autoSpin;
  $('btnSpin').classList.toggle('on', viewport.autoSpin);
};
document.querySelectorAll('[data-cam]').forEach(b => {
  b.onclick = () => viewport.setCameraPreset(b.dataset.cam);
});
$('btnRepairAll').onclick = () => {
  sim.repairAllFaults();
  renderFaults();
  renderWire();
  renderInspector();
};
$('logProtoFilter').onchange = (e) => { logFilterProto = e.target.value; renderBusLog(true); };
$('logErrOnly').onchange = (e) => { logFilterErr = e.target.checked; renderBusLog(true); };
$('btnScenNext').onclick = () => {
  if ($('btnScenNext').disabled) return;
  scenarioStepIdx++;
  if (!activeScenario || scenarioStepIdx >= activeScenario.steps.length) stopScenario();
  else applyScenarioStep();
};
$('btnScenExit').onclick = stopScenario;

// ── Main 60fps Loop ──────────────────────────────────────────────────────────
populateVehicleSelect();
loadActiveVehicle(true);
if (qs.get('scenario')) startScenario(qs.get('scenario'));

let lastT = performance.now();
let uiAccum = 0;

function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  sim.tick(dt);
  viewport.render(sim, dt);

  uiAccum += dt;
  if (uiAccum >= 0.14) {
    uiAccum = 0;
    const totalTx = Array.from(sim.busState.values()).reduce((a, b) => a + b.txCount, 0);
    const totalErr = Array.from(sim.busState.values()).reduce((a, b) => a + b.errCount, 0);
    const faultsCount = sim.activeFaults.size;
    $('hudStats').innerHTML = `t=${sim.simTime.toFixed(1)}s · <b>${totalTx}</b> frames · ${totalErr ? `<span style="color:#f87171">${totalErr} err</span>` : '0 err'} · ${faultsCount ? `<span style="color:#fbbf24">${faultsCount} fault(s)</span>` : 'NOMINAL'}`;

    pollScenario();
    if (activeTab === 'display') renderDisplay();
    else if (activeTab === 'log') renderBusLog(false);
    else if (activeTab === 'wire') renderWire();
    else if (activeTab === 'inspector') renderInspector();
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
