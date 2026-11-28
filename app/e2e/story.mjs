// Story walker: plays a persona's story and counts the taps a person must make to see value (decision C35 and the
// "magic" rule: no manual work). Typing is not counted; every click and every Enter, Tab or Escape is.
// Each goal has a baseline in tap-baseline.json that can only go down. A higher count fails. A lower count
// lowers the baseline (commit it). Screens are saved to e2e/screens/ (not committed) for the reviewer to look at.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { URL_, countTaps, firstTimeSetup, launch, mockAi, startServer } from './harness.mjs';
import { MEERA } from './personas/meera.mjs';

const BASELINE = new URL('./tap-baseline.json', import.meta.url);
const SHOTS = new URL('./screens/', import.meta.url);
mkdirSync(SHOTS, { recursive: true });

const stop = await startServer();
const browser = await launch();
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage();
  const taps = await countTaps(page);
  await mockAi(page, { calls: [], cardCalls: [], threadCalls: [] });
  const shot = (name) => page.screenshot({ path: new URL(`${MEERA.name.toLowerCase()}-${name}.png`, SHOTS).pathname });

  await page.goto(URL_);
  await firstTimeSetup(page);
  const say = async (text) => {
    await page.getByLabel('Write to Void').fill(text);
    const before = await taps();
    await page.keyboard.press('Enter');
    await page.getByText('Which part of that review is still with you?', { exact: true }).last().waitFor();
    return { before, after: await taps() }; // the Enter that sends is the writing itself, so it is not part of any goal
  };
  const cardVisible = () => page.locator('article[aria-label^="Card:"]').first().waitFor();

  // The user's story: talk, and watch. Cards and links appear inside Talk by themselves (a long message or every 3 messages
  // starts the card job), so the goal is the taps between sending a message and seeing what Void made.
  const first = await say(MEERA.first);
  await shot('talk');
  await page.locator('section[aria-label="Your story so far"]', { hasText: MEERA.cards[0] }).waitFor();
  const firstCard = (await taps()) - first.after;
  await shot('first-card');

  const second = await say(MEERA.second);
  await page.getByText(/Linked ".*" and ".*": same pattern/).waitFor();
  const firstThread = (await taps()) - second.after;
  await shot('first-thread');
  // The Board shows the same story, for anyone who wants the whole picture.
  await page.getByText('Board', { exact: true }).first().click();
  await page.getByRole('button', { name: `Thread: ${MEERA.thread}` }).waitFor();
  for (const title of MEERA.cards) await page.locator(`article[aria-label="Card: ${title}"]`).waitFor();

  const got = { firstCard, firstThread };
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
  console.log(`story walker (${MEERA.name}): taps ${JSON.stringify(got)}, baseline ${JSON.stringify(base)}`);
  const worse = Object.keys(base).filter((k) => got[k] > base[k]);
  assert.deepEqual(worse, [], `more taps than the baseline for: ${worse.join(', ')}. A feature must not add manual steps (CLAUDE.md, no new manual step).`);
  const better = Object.keys(base).filter((k) => got[k] < base[k]);
  if (better.length) { writeFileSync(BASELINE, JSON.stringify({ ...base, ...Object.fromEntries(better.map((k) => [k, got[k]])) }, null, 2) + '\n'); console.log(`baseline lowered for ${better.join(', ')}: commit tap-baseline.json`); }
} finally { await browser.close(); stop(); }
console.log('story: ok');
