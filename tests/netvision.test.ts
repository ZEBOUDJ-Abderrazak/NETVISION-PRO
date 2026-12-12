import test from 'node:test';
import assert from 'node:assert/strict';
import { runAutomatedTestSuite } from '../backend/tests/suiteRunner.ts';

test('NETVISION PRO full real-data unit & integration suite', async () => {
  const report = await runAutomatedTestSuite();
  console.log(`\nNETVISION PRO Test Report: ${report.passed} passed, ${report.failed} failed, ${report.skipped} skipped (total ${report.total})`);
  for (const r of report.results) {
    console.log(`  [${r.status.toUpperCase()}] ${r.name} (${r.durationMs}ms)${r.message ? ` — ${r.message}` : ''}`);
  }
  assert.equal(report.failed, 0, `Expected 0 failed tests, got ${report.failed}`);
});
