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
  const calls = [], hosts = new Set(), cardCalls = [];
  page.on('request', (r) => { const h = new URL(r.url()).host; if (!r.url().startsWith(URL_.slice(0, -1))) hosts.add(h); });
  await page.route('**/generativelanguage.googleapis.com/**', (route) => {
    const u = route.request().url(); calls.push(u);
    if (u.includes('batchEmbedContents')) return route.fulfill({ json: { embeddings: JSON.parse(route.request().postData()).requests.map(() => ({ values: [0.1, 0.2, 0.3] })) } });
    if (u.includes('generateContent') && route.request().postData().includes('inlineData'))
      return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ turns: [{ speaker: 'Speaker 1', text: 'Sunday lunch with my sister felt tense again.' }], unclear: ['tense'] }) }] } }] } });
    if (u.includes('generateContent') && route.request().postData().includes("Void's card writer")) {
      const said = JSON.parse(route.request().postData()).contents[0].parts[0].text; cardCalls.push(said);
      const id = said.match(/\[([^\]]+)\] You: Review went badly/)?.[1];
      const cards = id ? [{ kind: 'new', title: 'Froze in the review', summary: 'The review went badly and I replayed it.', points: ['I froze again'],
        sources: [{ id, quote: 'I froze again' }], tags: { people: [], feelings: ['froze'], places: ['work'] } }] : [];
      return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ cards }) }] } }] } });
    }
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

  // F9: leaving Talk ended the session, so Void proposed a card. It is only a proposal until Keep.
  await page.getByText('Void noticed 1 thing').waitFor();
  assert.equal(cardCalls.length, 1, 'one card call for the session');
  assert.ok(!cardCalls[0].includes('kill myself'), 'heavy-moment messages are not sent for cards');
  const keptCards = () => page.locator('article[aria-label^="Card:"]').count();
  await page.getByText('Board', { exact: true }).first().click();
  await page.getByText('Void noticed 1 thing').waitFor();
  assert.equal(await keptCards(), 0, 'no card is created without a Keep');
  await page.locator('article.proposal').getByText('Keep', { exact: true }).click();
  await page.locator('article[aria-label="Card: Froze in the review"]').waitFor();
  assert.equal(await page.getByText('Void noticed').count(), 0, 'the tray empties after Keep');
  await page.getByText('The whole story').click();
  await page.locator('.story', { hasText: 'Review went badly today. I froze again and replayed it all evening.' }).waitFor();
  await page.getByText('Go to this message').click();
  await page.locator('.bubble.focused', { hasText: 'Review went badly today' }).waitFor(); // the card links back to the exact message
  await page.getByText('Talk', { exact: true }).first().click();

  await page.getByText('Just listen').click();
  await page.waitForFunction(() => document.querySelector('.talk input[type=checkbox]')?.checked);

  // F8: a WhatsApp .opus voice note dragged in becomes a draft, and is saved only when the user confirms.
  const voiceStart = Date.now();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([79, 103, 103, 83, 0, 2])], 'PTT-20261128-WA0003.opus', { type: '' }));
    const talk = document.querySelector('.talk');
    talk.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    talk.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.getByText('Check the transcript', { exact: true }).waitFor();
  await page.getByText("I couldn't hear parts of this clearly. Please check the transcript.").waitFor();
  assert.equal(await page.locator('.voicedraft mark').innerText(), 'tense', 'the unsure word is marked');
  assert.equal(await page.locator('.thread .bubble.you', { hasText: 'Sunday lunch' }).count(), 0, 'nothing is saved before the user confirms');
  await page.locator('.voicedraft').getByText('Edit').click();
  await page.getByLabel('Transcript part 1').fill('Sunday lunch with my sister felt tense again, like last time.');
  await page.getByText('Save transcript').click();
  await page.locator('.thread .bubble.you', { hasText: 'like last time.' }).waitFor();
  assert.ok(Date.now() - voiceStart < 60_000, 'confirmed in under a minute (AI mocked)');

  // F6 on the voice path: heavy words in a saved voice note get the step-back line and the offer of the user's own people.
  const heavyLines = () => page.getByText('That sounds really heavy').count();
  const offers = () => page.getByText('Talk to Kabir').count();
  const [h0, o0] = [await heavyLines(), await offers()];
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array([79, 103, 103, 83, 0, 2])], 'PTT-20261128-WA0004.opus', { type: '' }));
    const talk = document.querySelector('.talk');
    talk.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    talk.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await page.getByText('Check the transcript', { exact: true }).waitFor();
  await page.locator('.voicedraft').getByText('Edit').click();
  await page.getByLabel('Transcript part 1').fill("Some days I don't want to be here anymore.");
  const chatBeforeHeavyVoice = chatCalls();
  await page.getByText('Save transcript').click();
  await page.locator('.thread .bubble.you', { hasText: 'be here anymore' }).waitFor();
  assert.equal(await heavyLines(), h0 + 1, 'a heavy voice note gets the step-back line');
  assert.equal(await offers(), o0 + 1, 'a heavy voice note offers the safe-space person');
  assert.equal(chatCalls(), chatBeforeHeavyVoice, 'the heavy check on a voice note makes no AI call');

  await page.reload();
  await page.getByLabel('Passphrase').fill('correct horse battery'); await page.keyboard.press('Enter');
  await page.getByText('Review went badly today').waitFor();
  await page.getByText('like last time.').waitFor(); // the confirmed voice note survived lock and reload
  await page.getByText('Board', { exact: true }).first().click();
  await page.locator('article[aria-label="Card: Froze in the review"]').waitFor(); // the kept card survived too
  assert.equal(await page.getByText('Void noticed').count(), 0, 'nothing is proposed twice');

  assert.deepEqual([...hosts], ['generativelanguage.googleapis.com'], 'only the AI provider is contacted');
  console.log('e2e: ok');
} finally { await browser.close(); stop(); }
