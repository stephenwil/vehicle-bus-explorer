// Headless Chromium + SwiftShader E2E smoke test & visual QA capture
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = require(process.env.PW || '/home/stephenwil/repos/tessera-high-res/node_modules/playwright-core');
const EXE = process.env.CHROME || '/home/stephenwil/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';

const port = 18435;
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

  // Click through tabs on UH-60
  for (const tab of ['controls', 'log', 'decoder', 'wire', 'inspector', 'faults', 'scenarios']) {
    await page.click(`#tabs button[data-tab="${tab}"]`);
    await page.waitForTimeout(200);
  }
  await page.click('#tabs button[data-tab="wire"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, 'qa_uh60_wire.png') });

  // 2. M1A2 SEPv3 + Trophy APS running full kill-chain scenario
  await page.goto(`http://127.0.0.1:${port}/?vehicle=abrams&variant=m1a2_sepv3_trophy&scenario=abrams_full_killchain`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(outDir, 'qa_abrams.png') });

  // 3. HMMWV J1939 CAN-H Short scenario -> Decoder + Wire Scope
  await page.goto(`http://127.0.0.1:${port}/?vehicle=hmmwv&variant=m1151_crows&scenario=hm_can_busoff`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outDir, 'qa_hmmwv_decoder.png') });
  await page.click('#btnScenNext'); // Trigger CAN-H short on Wire & Power tab
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(outDir, 'qa_hmmwv_can_short.png') });

  // 4. Verify all 9 vehicles load without console errors
  for (const vid of ['uh60', 'c17', 'c130j', 'ch47', 'hmmwv', 'm113', 'stryker', 'bradley', 'abrams']) {
    await page.selectOption('#selVehicle', vid);
    await page.waitForTimeout(250);
  }

  console.log('UI SMOKE COMPLETE. Console/Page errors:', errs.length);
  if (errs.length) {
    for (const e of errs) console.error('  ✗', e);
    process.exitCode = 1;
  } else {
    console.log('  ✓ All 9 vehicles, tabs, scenarios & WebGL renders passed with 0 errors!');
  }
} finally {
  await browser.close();
  srv.kill();
}
