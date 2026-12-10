// Runs core_test.mjs, then every other *_test.mjs in this folder. Exits non-zero on any failure.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = ['core_test.mjs', ...readdirSync(dir).filter(f => f.endsWith('_test.mjs') && f !== 'core_test.mjs').sort()];
let bad = 0;
for (const f of files) {
  console.log(`\n=== ${f} ===`);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit' });
  if (r.status !== 0) bad++;
}
console.log(bad ? `\n${bad} test file(s) FAILED.` : `\nAll ${files.length} test files passed.`);
process.exit(bad ? 1 : 0);
