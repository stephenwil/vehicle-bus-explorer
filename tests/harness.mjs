// Tiny shared test harness: test(name, fn) runs immediately; summary() reports and sets the exit code.
let passed = 0;
let failed = 0;

export function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${String(err && err.stack || err).split('\n').join('\n    ')}`);
  }
}

export function summary() {
  console.log(failed ? `\n${failed} FAILED, ${passed} passed.` : `\nALL ${passed} TESTS PASSED.`);
  if (failed) process.exitCode = 1;
  return { passed, failed };
}
