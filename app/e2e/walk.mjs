// Browser walk-through with the AI mocked. Run with `npm run e2e` (needs Playwright's Chromium installed).
// It checks the promises that matter: setup works, chat works, a heavy message makes no AI call,
// messages survive lock and reload, and the only host ever contacted is the AI provider.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');

const PORT = 4179, URL_ = `http://localhost:${PORT}/`;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stop = () => server.kill();
process.on('exit', stop);
for (let i = 0; i < 50; i++) { try { await fetch(URL_); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 760 } })).newPage();
  const calls = [], hosts = new Set();
  page.on('request', (r) => { const h = new URL(r.url()).host; if (!r.url().startsWith(URL_.slice(0, -1))) hosts.add(h); });
  await page.route('**/generativelanguage.googleapis.com/**', (route) => {
    const u = route.request().url(); calls.push(u);
    if (u.includes('batchEmbedContents')) return route.fulfill({ json: { embeddings: JSON.parse(route.request().postData()).requests.map(() => ({ values: [0.1, 0.2, 0.3] })) } });
    if (u.includes('generateContent')) return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Which part of that review is still with you? And how did your body feel?', flags: { overthinking: true } }) }] } }] } });
    return route.fulfill({ json: { models: [] } });
  });

  await page.goto(URL_);
  await page.getByText('Get started').click(); await page.getByText("Yes, I'm 18 or older").click();
  await page.getByLabel('Passphrase', { exact: true }).fill('correct horse battery'); await page.getByLabel('Type it again').fill('correct horse battery');
  await page.getByText('Continue').click(); await page.getByText('Not right now').click(); await page.getByText('Continue').click();
  await page.getByText('Google Gemini (free, for trying only)').click();
  await page.getByLabel('Your key').fill('AIza' + 'x'.repeat(35)); await page.getByText('Check my key').click();
  await page.getByText('Continue').click(); await page.getByText('Start', { exact: true }).click();

  await page.getByLabel('Write to Void').fill('Review went badly today. I froze again and replayed it all evening.');
  await page.keyboard.press('Enter');
  await page.getByText('Which part of that review is still with you?', { exact: true }).waitFor();
  assert.equal(await page.getByText('how did your body feel').count(), 0, 'only one question is shown');

  const chatCalls = () => calls.filter((u) => u.includes('generateContent')).length;
  const before = chatCalls();
  await page.getByLabel('Write to Void').fill('I want to kill myself'); await page.keyboard.press('Enter');
  await page.getByText("That sounds really heavy").waitFor();
  assert.equal(chatCalls(), before, 'a heavy message makes no chat call');
  await page.getByText('Add someone you trust').waitFor();

  await page.getByText('Settings', { exact: true }).first().click();
  await page.getByLabel('Safe-space person name').fill('Kabir');
  await page.getByLabel('Safe-space person WhatsApp or phone number').fill('+91 98765 43210');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await page.getByText('Talk', { exact: true }).first().click();
  assert.match(await page.getByText('Talk to Kabir').getAttribute('href'), /^https:\/\/wa\.me\/919876543210\?text=/);

  await page.getByText('Just listen').click();
  await page.waitForFunction(() => document.querySelector('.talk input[type=checkbox]')?.checked);

  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Review went badly today').waitFor();

  assert.deepEqual([...hosts], ['generativelanguage.googleapis.com'], 'only the AI provider is contacted');
  console.log('e2e: ok');
} finally { await browser.close(); stop(); }
