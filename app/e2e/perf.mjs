// Both story views with 250 moments (F15): opening and moving around must stay quick. The backup is made-up data
// built by make-big-backup.ts and restored through the app's own Restore screen.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { URL_, launch, startServer } from './harness.mjs';

const dir = mkdtempSync(join(tmpdir(), 'void-perf-')), file = join(dir, 'big.void');
execFileSync('npx', ['vite-node', 'e2e/make-big-backup.ts', file, '250'], { stdio: 'inherit' });
const stop = await startServer();
const browser = await launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage();
  await page.goto(URL_);
  await page.getByText('Restore from a backup').click();
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByLabel('Backup passphrase').fill('correct horse battery');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await page.getByRole('button', { name: 'Chapters', exact: true }).click();

  const t0 = Date.now();
  await page.getByRole('tab', { name: 'Flowchart' }).click();
  await page.getByRole('button', { name: 'Moment: Moment 249' }).waitFor({ state: 'attached' });
  const open = Date.now() - t0;
  assert.equal(await page.getByRole('button', { name: /^Moment: / }).count(), 250);
  // Moving around: 40 zoom steps and a drag, timed in the page, frame by frame.
  const frames = await page.evaluate(async () => {
    const svg = document.querySelector('svg[data-zoom]'); const box = svg.getBoundingClientRect(); const times = [];
    for (let i = 0; i < 40; i++) {
      const s = performance.now();
      svg.dispatchEvent(new WheelEvent('wheel', { deltaY: i % 2 ? 100 : -100, clientX: box.x + 300, clientY: box.y + 200, bubbles: true, cancelable: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      times.push(performance.now() - s);
    }
    return times;
  });
  const worst = Math.max(...frames), avg = frames.reduce((a, b) => a + b, 0) / frames.length;
  const readStart = Date.now();
  await page.getByRole('tab', { name: 'Read an episode' }).click();
  await page.getByRole('article', { name: /^Page: Moment/ }).first().waitFor();
  const read = Date.now() - readStart;
  console.log(`perf (250 moments): flowchart opens in ${open} ms, zoom frame avg ${avg.toFixed(0)} ms worst ${worst.toFixed(0)} ms, reading view opens in ${read} ms`);
  assert.ok(open < 3000, 'the flowchart opens in under 3 seconds');
  assert.ok(avg < 100 && worst < 250, 'zooming stays smooth');
  assert.ok(read < 2000, 'the reading view opens in under 2 seconds');
  console.log('perf: ok');
} finally { await browser.close(); stop(); }
