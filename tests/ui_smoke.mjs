// Headless Chromium + SwiftShader E2E smoke test & visual QA capture (all 12 platforms)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = require(process.env.PW || '/home/stephenwil/repos/tessera-high-res/node_modules/playwright-core');
const EXE = process.env.CHROME || '/home/stephenwil/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

const port = 18436;
const srv = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 600));

const outDir = process.argv[2] || path.resolve(ROOT, '..');
const browser = await chromium.launch({
  executablePath: EXE,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

const errs = [];
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
  page.on('pageerror', e => errs.push('PAGEERR: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE: ' + m.text()); });

  // 1. UH-60M DAP (Display tab + 3D X-Ray)
  await page.goto(`http://127.0.0.1:${port}/?vehicle=uh60&variant=mh60m_dap`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'qa_uh60.png') });

  // MFD page keys: every page draws, and BUS is last; then a dual 1553 cut raises red WARNINGs
  const mfdPages = await page.$$eval('#mfdPages button[data-page]', bs => bs.map(b => b.dataset.page));
  if (mfdPages.join() !== 'FLT,ENG,FUEL,NAV,SMS,BUS') throw new Error(`UH-60 MFD pages: ${mfdPages}`);
  for (const pg of mfdPages) {
    await page.click(`#mfdPages button[data-page="${pg}"]`);
    await page.waitForTimeout(200);
    if (!(await page.isVisible(`#mfdPages button.on[data-page="${pg}"]`))) throw new Error(`MFD page ${pg} not selected`);
    await page.screenshot({ path: path.join(outDir, `qa_mfd_${pg.toLowerCase()}.png`), clip: await page.$eval('#mfdCanvas', c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }) });
  }
  if (await page.$('#cwPanel .cw-WARNING')) throw new Error('healthy UH-60 shows a WARNING');
  await page.evaluate(() => { window.__vbe.sim.toggleFault('cut_1553_a', true); window.__vbe.sim.toggleFault('cut_1553_b', true); });
  await page.waitForTimeout(1600);
  if (!(await page.$('#cwPanel .cw-WARNING'))) throw new Error('dual 1553 cut raised no WARNING in the panel');
  await page.screenshot({ path: path.join(outDir, 'qa_cw_panel.png') });
  await page.evaluate(() => window.__vbe.sim.repairAllFaults());

  // Click through tabs on UH-60
  for (const tab of ['controls', 'log', 'decoder', 'wire', 'inspector', 'faults', 'scenarios']) {
    await page.click(`#tabs button[data-tab="${tab}"]`);
    await page.waitForTimeout(180);
  }
  await page.click('#tabs button[data-tab="wire"]');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(outDir, 'qa_uh60_wire.png') });

  // Faults pane: Vehicle, one section per bus, then Nodes; a generated fault toggles and stays visible
  await page.click('#tabs button[data-tab="faults"]');
  const groups = await page.$$eval('#faultGrid details.fault-sec', ds => ds.map(d => d.dataset.group));
  if (groups[0] !== 'Vehicle' || groups[groups.length - 1] !== 'Nodes' || groups.length < 4) throw new Error(`fault groups: ${groups}`);
  await page.click('#faultGrid details.fault-sec:nth-of-type(2) summary');
  await page.click('#faultGrid button[data-fid^="cut_a:"]');
  await page.waitForTimeout(250);
  if (!(await page.isVisible('#faultGrid button.err-btn[data-fid^="cut_a:"]'))) throw new Error('generated fault did not toggle on');
  await page.screenshot({ path: path.join(outDir, 'qa_faults.png') });
  await page.click('#btnRepairAll');

  // 2. M1A2 SEPv3 + Trophy APS running full kill-chain scenario
  await page.goto(`http://127.0.0.1:${port}/?vehicle=abrams&variant=m1a2_sepv3_trophy&scenario=abrams_full_killchain`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(850);
  await page.screenshot({ path: path.join(outDir, 'qa_abrams.png') });

  // 3. Eurofighter Typhoon Tranche 4 (ECRS AESA) — STANAG 3910 Optical Star failover
  await page.goto(`http://127.0.0.1:${port}/?vehicle=typhoon&variant=tranche4_ecrs&scenario=typhoon_3910_star`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(750);
  await page.click('#btnScenNext'); // Cut Optical Star A -> Wire & Power scope showing 1M LS + 20M Optical failover
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outDir, 'qa_typhoon.png') });

  // 3b. Typhoon variant loadouts: each variant hangs its own stores; Stores toggle hides them
  for (const [variant, shot] of [['tranche3a', 'qa_typhoon_swing.png'], ['twin_seat', 'qa_typhoon_t3.png']]) {
    await page.goto(`http://127.0.0.1:${port}/?vehicle=typhoon&variant=${variant}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(650);
    if (await page.isHidden('#btnStores')) throw new Error(`Stores button hidden on Typhoon ${variant}`);
    await page.screenshot({ path: path.join(outDir, shot) });
  }
  await page.click('#btnStores');
  await page.waitForTimeout(150);
  await page.click('#btnStores');

  // 4. F-35B STOVL Lightning II — AS5643 Self-Healing Loop & VPC Decoder
  await page.goto(`http://127.0.0.1:${port}/?vehicle=f35&variant=f35b&scenario=f35_loop_heal`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(750);
  await page.screenshot({ path: path.join(outDir, 'qa_f35.png') });

  // 5. Ford Ranger Wildtrak PX3 — 11-bit ISO 11898 CAN + GWM Gateway Forwarding
  await page.goto(`http://127.0.0.1:${port}/?vehicle=ranger&variant=px3_wildtrak&scenario=ranger_gwm_gateway`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(750);
  await page.click('#btnScenNext'); // Show 11-bit CAN Decoder with CRC-15 & yellow stuff bits
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outDir, 'qa_ranger.png') });

  // 6. C-17 Globemaster III — lofted widebody, swept high wing & T-tail
  await page.goto(`http://127.0.0.1:${port}/?vehicle=c17`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(750);
  await page.screenshot({ path: path.join(outDir, 'qa_c17.png') });

  // 7. Verify all 12 vehicles load without console errors
  const allVehicles = ['uh60', 'c17', 'c130j', 'ch47', 'typhoon', 'f35', 'hmmwv', 'm113', 'stryker', 'bradley', 'abrams', 'ranger'];
  for (const vid of allVehicles) {
    await page.selectOption('#selVehicle', vid);
    await page.waitForTimeout(220);
  }

  if (!(await page.isHidden('#btnStores'))) throw new Error('Stores button should be hidden on vehicles without stores');

  // 8. Scope button on a Bus Log row opens the Wire tab with a populated logic analyser (1553 and CAN)
  for (const [url, shot] of [
    ['?vehicle=typhoon&variant=tranche4_ecrs', 'qa_scope_1553.png'],
    ['?vehicle=ranger&variant=px3_wildtrak', 'qa_scope_can.png'],
  ]) {
    await page.goto(`http://127.0.0.1:${port}/${url}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    await page.click('#tabs button[data-tab="log"]');
    await page.waitForTimeout(300);
    await page.click('#logBody tr[data-seq] button[data-scope]');
    await page.waitForTimeout(500);
    if (await page.isHidden('#pane-wire')) throw new Error(`Scope button did not open the Wire tab (${url})`);
    const info = await page.evaluate(() => {
      const c = document.getElementById('logicCanvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const bg = [d[0], d[1], d[2]];
      let diff = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 30) diff++;
      return diff;
    });
    if (info < 200) throw new Error(`#logicCanvas looks blank (${info} px differ) for ${url}`);
    await page.evaluate(() => document.getElementById('logicCanvas').scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(outDir, shot) });
  }

  // 8b. Stick pad: real pointer drag to top-right feeds the plant and the FLT attitude display
  await page.goto(`http://127.0.0.1:${port}/?vehicle=uh60`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.click('#mfdPages button[data-page="FLT"]');
  await page.waitForTimeout(300);
  const mfdBefore = await page.evaluate(() => document.getElementById('mfdCanvas').toDataURL());
  await page.click('#tabs button[data-tab="controls"]');
  await page.waitForTimeout(200);
  const pb = await page.locator('#stickPad').boundingBox();
  if (!pb) throw new Error('#stickPad has no box');
  await page.mouse.move(pb.x + pb.width / 2, pb.y + pb.height / 2);
  await page.mouse.down();
  await page.mouse.move(pb.x + pb.width - 2, pb.y + 2, { steps: 6 });
  await page.mouse.up();
  const pl = await page.evaluate(() => ({ roll: window.__vbe.sim.plant.roll, pitch: window.__vbe.sim.plant.pitch }));
  if (!(pl.roll > 20 && pl.pitch > 10)) throw new Error('stick pad drag did not set roll/pitch: ' + JSON.stringify(pl));
  const sliderRoll = await page.$eval('input[data-ckey="roll"]', i => Number(i.value));
  if (Math.abs(sliderRoll - pl.roll) > 1) throw new Error('roll slider did not follow pad: ' + sliderRoll);
  await page.click('#tabs button[data-tab="display"]');
  await page.waitForTimeout(1000);
  const mfdAfter = await page.evaluate(() => document.getElementById('mfdCanvas').toDataURL());
  if (mfdAfter === mfdBefore) throw new Error('FLT attitude display did not change after pad drag');
  await page.click('#tabs button[data-tab="controls"]');
  await page.focus('#stickPad');
  await page.keyboard.press('Space');
  const rc = await page.evaluate(() => window.__vbe.sim.plant.roll);
  if (rc !== 0) throw new Error('Space did not recentre air pad, roll=' + rc);
  await page.goto(`http://127.0.0.1:${port}/?vehicle=hmmwv`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.click('#tabs button[data-tab="controls"]');
  await page.focus('#stickPad');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowUp');
  const gp = await page.evaluate(() => ({ s: window.__vbe.sim.plant.steer, t: window.__vbe.sim.plant.throttle }));
  if (!(gp.s === 2 && gp.t > 0)) throw new Error('ground pad keys: ' + JSON.stringify(gp));

  // 8c. Scenario player: focus dims the scene, select+scope opens the Wire tab, waitFor gates Next, exit restores
  await page.goto(`http://127.0.0.1:${port}/?vehicle=uh60`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const { sim, startScenario } = window.__vbe;
    const bus = sim.config.buses.find(b => b.protocol === '1553B');
    let t0 = null;
    sim.config.scenarios.push({ id: 'smoke_player', name: 'Smoke player', summary: 's', steps: [
      { title: 'Focus and scope', text: 'Look at the trace.', evidence: 'Look at the scope trace of the selected frame.', tab: 'display',
        focus: { buses: [bus.id], nodes: bus.nodes }, camera: 'top', select: { busId: bus.id }, scope: true,
        action: (s) => { t0 = s.simTime; }, waitFor: (s) => s.simTime > t0 + 0.8, waitText: 'Waiting for 0.8 s of bus time' },
      { title: 'Done', text: 'End.' },
    ] });
    startScenario('smoke_player');
  });
  await page.waitForTimeout(100);
  if (!(await page.$eval('#btnScenNext', b => b.disabled))) throw new Error('Next should be disabled while waiting');
  if (!(await page.innerText('#scenWait')).includes('Waiting for')) throw new Error('waitText not shown');
  if (!(await page.innerText('#scenEvidence')).includes('scope trace')) throw new Error('evidence not shown');
  const dimmed = await page.evaluate(() => {
    const v = window.__vbe.viewport;
    return { nodes: [...v.nodeMeshes.values()].filter(i => i.mat.opacity === 0.15).length, total: v.nodeMeshes.size };
  });
  if (!(dimmed.nodes > 0 && dimmed.nodes < dimmed.total)) throw new Error('focus did not dim a strict subset of nodes: ' + JSON.stringify(dimmed));
  await page.waitForTimeout(1500);
  if (await page.$eval('#btnScenNext', b => b.disabled)) throw new Error('Next did not re-enable after waitFor held');
  if (await page.isHidden('#pane-wire')) throw new Error('scope: true did not open the Wire tab');
  const sel = await page.evaluate(() => ({ bus: window.__vbe.sim.selectedFrame?.busId, want: window.__vbe.sim.config.buses.find(b => b.protocol === '1553B').id }));
  if (sel.bus !== sel.want) throw new Error('select did not pick a frame on the bus: ' + JSON.stringify(sel));
  await page.screenshot({ path: path.join(outDir, 'qa_scenario_focus.png') });
  await page.click('#btnScenNext');
  await page.click('#btnScenNext');   // finish -> stopScenario clears focus
  const restored = await page.evaluate(() => {
    const v = window.__vbe.viewport;
    return [...v.nodeMeshes.values()].every(i => i.mat.opacity === 1 && !i.mat.transparent && i.ringMat.opacity === 0.65)
      && [...v.busGroups.values()].every(g => { let ok = true; g.traverse(o => { if (o.material && ![0.72, 0.35].includes(o.material.opacity)) ok = false; }); return ok; });
  });
  if (!restored) throw new Error('viewport.focus(null) did not restore original opacities');

  // 8d. viewport.focus uses literal lists: node-only dims every unlisted bus, bus-only dims every unlisted node
  const fr = await page.evaluate(() => {
    const v = window.__vbe.viewport;
    const busOp = (id) => { const ops = []; v.busGroups.get(id).traverse(o => { if (o.material) ops.push(o.material.opacity); }); return ops; };
    const allBuses = () => Object.fromEntries([...v.busGroups.keys()].map(id => [id, busOp(id)]));
    const nodeOps = () => Object.fromEntries([...v.nodeMeshes].map(([id, i]) => [id, i.mat.opacity]));
    const cfg = window.__vbe.sim.config;
    const hub = cfg.buses[0].nodes[0], keepBus = cfg.buses[0].id;
    v.focus({ nodes: [hub] });
    const nodeOnly = { nodes: nodeOps(), buses: allBuses(), hub };
    v.focus({ buses: [keepBus] });
    const busOnly = { nodes: nodeOps(), buses: allBuses(), keepBus };
    v.focus(null);
    const restored = { nodes: nodeOps(), buses: allBuses() };
    return { nodeOnly, busOnly, restored };
  });
  const allTubes = (m, f) => Object.values(m).every(arr => arr.every(f));
  if (!(allTubes(fr.nodeOnly.buses, o => o === 0.1))) throw new Error('node-only focus must dim every bus to 0.1');
  if (!Object.entries(fr.nodeOnly.nodes).every(([id, o]) => o === (id === fr.nodeOnly.hub ? 1 : 0.15))) throw new Error('node-only focus node opacities wrong');
  if (!Object.values(fr.busOnly.nodes).every(o => o === 0.15)) throw new Error('bus-only focus must dim every node to 0.15');
  for (const [id, ops] of Object.entries(fr.busOnly.buses)) {
    const lit = id === fr.busOnly.keepBus;
    if (!ops.every(o => lit ? o !== 0.1 : o === 0.1)) throw new Error(`bus-only focus: bus ${id} opacities ${ops}`);
  }
  if (!Object.values(fr.restored.nodes).every(o => o === 1) || !allTubes(fr.restored.buses, o => o !== 0.1 && o !== 0.15)) throw new Error('focus(null) did not restore nodes and buses');

  // 8e. Task 11 scenario evidence: a carried-over FCS frame and the UH-60 backup BC caution
  await page.goto(`http://127.0.0.1:${port}/?vehicle=typhoon&variant=tranche3a&scenario=typhoon_bus_load`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('#btnScenNext').disabled);
  await page.evaluate(() => {
    const sim = window.__vbe.sim;
    if (sim.getBusTiming('b1553_fcs').overruns !== 0) throw new Error('spare-time dump unexpectedly overran');
  });
  await page.click('#btnScenNext');
  await page.waitForFunction(() => !document.querySelector('#btnScenNext').disabled, { timeout: 5000 });
  const overrunEvidence = await page.evaluate(() => ({
    overruns: window.__vbe.sim.getBusTiming('b1553_fcs').overruns,
    selected: window.__vbe.sim.selectedFrame?.msgId,
    tab: document.querySelector('#pane-wire').classList.contains('on'),
    timeline: (() => {
      const canvas = document.getElementById('timelineCanvas');
      const hit = canvas._hits.find(h => h.tx.msgId === 'ty_maint_dump' && h.tx.startUs > 12500);
      if (!hit) return null;
      const spanUs = canvas._busy.current.reduce((end, tx) => Math.max(end, tx.startUs + tx.durUs), 12500);
      const expectedWidth = Math.max(4, hit.tx.durUs / spanUs * (canvas.width - 12));
      return Math.abs(hit.w - expectedWidth) < 1;
    })(),
  }));
  if (!(overrunEvidence.overruns > 0 && overrunEvidence.selected === 'ty_maint_dump' && overrunEvidence.tab && overrunEvidence.timeline)) {
    throw new Error('Typhoon overrun scenario did not select the dump on the Wire tab: ' + JSON.stringify(overrunEvidence));
  }
  await page.screenshot({ path: path.join(outDir, 'qa_typhoon_overrun.png') });

  await page.goto(`http://127.0.0.1:${port}/?vehicle=uh60&variant=uh60m&scenario=uh60_bc_takeover`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__vbe.sim.paused && !window.__vbe.sim.busState.get('b1553_flt').bcFail?.tookOver, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('#cwPanel').innerText.includes('BC SILENT'));
  if (!(await page.innerText('#cwPanel')).includes('WARNING')) throw new Error('BC silent state did not render as a WARNING');
  await page.click('#btnScenNext');   // step 2: silent minor frames on the Wire tab timeline, still paused
  await page.waitForFunction(() => !document.querySelector('#btnScenNext').disabled, { timeout: 5000 });
  await page.waitForTimeout(300);
  const silentEvidence = await page.evaluate(() => {
    const sim = window.__vbe.sim, bs = sim.busState.get('b1553_flt'), t = sim.getBusTiming('b1553_flt');
    return {
      paused: sim.paused, silent: !!bs.bcFail && !bs.bcFail.tookOver, empty: t.current.length === 0,
      wire: document.querySelector('#pane-wire').classList.contains('on'), selectedBus: sim.selectedFrame?.busId,
      card: document.querySelector('.bus-row[data-bus="b1553_flt"] .st')?.textContent || '',
      cardErr: !!document.querySelector('.bus-row[data-bus="b1553_flt"] .st.err'),
    };
  });
  if (!(silentEvidence.paused && silentEvidence.silent && silentEvidence.empty && silentEvidence.wire && silentEvidence.selectedBus === 'b1553_flt'
    && silentEvidence.card.includes('BC SILENT') && silentEvidence.cardErr)) {
    throw new Error('UH-60 takeover silent-frame step did not show an empty flight-bus frame and a BC SILENT bus card on the Wire tab: ' + JSON.stringify(silentEvidence));
  }
  await page.screenshot({ path: path.join(outDir, 'qa_uh60_bc_silent.png') });
  await page.click('#btnScenNext');   // step 3: resume, backup BC takes over
  await page.waitForFunction(() => window.__vbe.sim.busState.get('b1553_flt').bcFail?.tookOver === true, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector('#cwPanel').innerText.includes('BACKUP BC'));
  const takeoverEvidence = await page.evaluate(() => ({
    controller: window.__vbe.sim.busState.get('b1553_flt').activeBc,
    panel: document.querySelector('#cwPanel').innerText,
  }));
  if (takeoverEvidence.controller !== 'afcs' || !takeoverEvidence.panel.includes('BACKUP BC')) {
    throw new Error('UH-60 takeover scenario did not show the backup BC caution: ' + JSON.stringify(takeoverEvidence));
  }
  await page.screenshot({ path: path.join(outDir, 'qa_uh60_bc_takeover.png') });

  // R11: a scenario may pause the sim, but Exit and any vehicle load must leave it running
  const runningState = () => page.evaluate(() => ({ paused: window.__vbe.sim.paused, label: document.querySelector('#btnPause').textContent }));
  const assertRunning = async (when) => {
    const st = await runningState();
    if (st.paused || !st.label.includes('Pause')) throw new Error(`sim not running after ${when}: ${JSON.stringify(st)}`);
  };
  await page.evaluate(() => window.__vbe.startScenario('uh60_bc_takeover'));
  await page.waitForFunction(() => window.__vbe.sim.paused);
  await page.click('#btnScenExit');
  await assertRunning('scenario Exit');
  await page.evaluate(() => window.__vbe.startScenario('uh60_bc_takeover'));
  await page.waitForFunction(() => window.__vbe.sim.paused);
  await page.selectOption('#selVehicle', 'typhoon');
  await page.waitForTimeout(300);
  await assertRunning('a vehicle switch');
  await page.selectOption('#selVehicle', 'uh60');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__vbe.startScenario('uh60_bc_takeover'));
  await page.waitForFunction(() => window.__vbe.sim.paused);
  await page.selectOption('#selVariant', 'mh60m_dap');
  await page.waitForTimeout(300);
  await assertRunning('a variant switch');

  // 9. Decoder additions: 1553 mode code (MC17 broadcast sync) and CAN error frame
  await page.goto(`http://127.0.0.1:${port}/?vehicle=uh60`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const sim = window.__vbe.sim;
    const bus = [...sim.busState.values()].find(b => b.protocol === '1553B');
    const src = [...sim.nodeState.values()].find(n => n.isController && n.primaryBus === bus.id);
    const before = sim.frameSeq;
    sim._transmitMessage({
      id: 'test_sync', name: 'Broadcast sync', bus: bus.id, src: src.id, dst: [], periodMs: 100,
      build: () => ({ xfer: 'BCAST', rt: 31, mc: 17, dataWords: [0x0042], summary: 'Sync' }),
    }, false);
    sim.selectedFrame = sim.log.find(f => f.msgId === 'test_sync');
    if (!sim.selectedFrame) throw new Error('test frame not logged (frameSeq ' + before + ')');
  });
  await page.click('#tabs button[data-tab="decoder"]');
  await page.waitForTimeout(300);
  const decTxt = await page.innerText('#decoderBox');
  for (const want of ['Synchronise (with data word)', 'no status word (broadcast)']) {
    if (!decTxt.includes(want)) throw new Error(`MC17 decoder missing "${want}"`);
  }
  await page.screenshot({ path: path.join(outDir, 'qa_decoder_mc17.png') });

  await page.goto(`http://127.0.0.1:${port}/?vehicle=hmmwv`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__vbe.sim.toggleFault('can_short', true));
  await page.waitForTimeout(1500);
  await page.click('#tabs button[data-tab="log"]');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const sim = window.__vbe.sim;
    const f = sim.log.find(x => x.isCanError);
    if (!f) throw new Error('no CAN error frame logged under can_short');
    document.querySelector(`#logBody button[data-dec="${f.seq}"]`).click();
  });
  await page.waitForTimeout(300);
  const canTxt = await page.innerText('#decoderBox');
  if (!canTxt.includes('Error flag')) throw new Error('CAN error decoder missing "Error flag"');
  await page.screenshot({ path: path.join(outDir, 'qa_decoder_canerr.png') });

  console.log('UI SMOKE COMPLETE. Console/Page errors:', errs.length);
  if (errs.length) {
    for (const e of errs) console.error('  ✗', e);
    process.exitCode = 1;
  } else {
    console.log(`  ✓ All ${allVehicles.length} vehicles, tabs, scenarios & WebGL renders passed with 0 errors!`);
  }
} finally {
  await browser.close();
  srv.kill();
}
