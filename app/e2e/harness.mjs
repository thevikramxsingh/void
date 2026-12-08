// Shared pieces of the browser tests: the preview server, the mocked AI provider, first-time setup and the tap counter.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
export const { chromium } = createRequire(import.meta.url)('playwright');

export const PORT = 4179, URL_ = `http://localhost:${PORT}/`;

export async function startServer() {
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
  process.on('exit', () => server.kill());
  for (let i = 0; i < 50; i++) { try { await fetch(URL_); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  return () => server.kill();
}

export const launch = () => chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

/** The AI provider is mocked. `rec` collects what was sent: { calls, cardCalls, threadCalls }. */
export async function mockAi(page, rec) {
await page.route('**/generativelanguage.googleapis.com/**', (route) => {
  const u = route.request().url(); rec.calls.push(u);
  if (u.includes('batchEmbedContents')) return route.fulfill({ json: { embeddings: JSON.parse(route.request().postData()).requests.map(() => ({ values: [0.1, 0.2, 0.3] })) } });
  if (u.includes('generateContent') && route.request().postData().includes('inlineData'))
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ turns: [{ speaker: 'Speaker 1', text: 'Sunday lunch with my sister felt tense again.' }], unclear: ['tense'] }) }] } }] } });
  if (u.includes('generateContent') && route.request().postData().includes("Void's card writer")) {
    const said = JSON.parse(route.request().postData()).contents[0].parts[0].text; rec.cardCalls.push(said);
    const id = said.match(/\[([^\]]+)\] You: Review went badly/)?.[1];
    const sleepId = said.match(/\[([^\]]+)\] You: I keep lying awake/)?.[1];
    const cards = id ? [{ kind: 'new', title: 'Froze in the review', summary: 'My manager made the review go badly and I replayed it.', points: ['I froze again'],
      sources: [{ id, quote: 'I froze again' }], tags: { people: ['manager'], feelings: ['froze'], places: ['work'] } }]
      : sleepId ? [{ kind: 'new', title: "Can't sleep", summary: 'Lying awake at 3 am most nights.', points: ['replaying what my manager said'],
        sources: [{ id: sleepId, quote: 'I keep lying awake at 3 am replaying what my manager said' }], tags: { people: ['manager'], feelings: ['restless'], places: ['home'] } }] : [];
    const presId = said.match(/\[([^\]]+)\] You: I gave the presentation/)?.[1];
    const wins = presId ? [{ text: 'Gave the presentation even though I was scared', source: presId, quote: 'gave the presentation even though I was scared' }] : [];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ cards, wins }) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes("Void's brief writer")) {
    rec.briefCalls = (rec.briefCalls ?? 0) + 1;
    const said = JSON.parse(route.request().postData()).systemInstruction?.parts?.[0]?.text ?? route.request().postData();
    const id = said.match(/- ([^:\s]+): Froze in the review/)?.[1];
    const mk = (text, quote) => ({ text, card: id, quote });
    const brief = { overview: [mk('I freeze when my manager puts me on the spot.', 'I froze again')], help: [mk('I want to stop freezing in reviews.', 'I froze again')],
      situation: [mk('My manager made a review go badly.', 'My manager made the review go badly')], task: [], action: [], result: [mk('I still freeze.', 'I froze again')] };
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify(brief) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes("Void's chapter writer")) {
    rec.chapterCalls = (rec.chapterCalls ?? 0) + 1;
    const sys = JSON.parse(route.request().postData()).systemInstruction?.parts?.[0]?.text ?? '';
    const froze = sys.match(/- ([^:\s]+): Froze in the review/)?.[1], sleep = sys.match(/- ([^:\s]+): Can't sleep/)?.[1];
    const chapters = froze && sleep ? [{ name: 'Work and nights', quote: 'I froze again', selfClaimed: false, cards: [],
      episodes: [{ name: 'Ep1 The review', cards: [froze] }, { name: 'Ep2 The nights', cards: [sleep] }] }] : [];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ chapters }) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes("Void's moment writer")) {
    rec.momentCalls = (rec.momentCalls ?? 0) + 1;
    const said = JSON.parse(route.request().postData()).contents[0].parts[0].text;
    const id = said.match(/\[([^\]]+)\] You: When I was nine/)?.[1];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'The school recital', what: 'I froze at the school recital while everyone watched, and replayed it for days.',
      felt: 'Terrified of disappointing my parents.', wish: '', blame: '', color: '#6f8b94', emoji: '😶', sources: [{ id, quote: 'I froze at the school recital' }] }) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes('The user is back after')) {
    rec.boosterCalls = (rec.boosterCalls ?? 0) + 1;
    const sys = JSON.parse(route.request().postData()).systemInstruction?.parts?.[0]?.text ?? '';
    const id = sys.match(/- ([^:\s]+): Froze in the review/)?.[1];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ opener: 'Last time you froze in that review and kept replaying it. Still?', card: id, quote: 'I froze again' }) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes('The user came back after time away')) {
    rec.boosterCalls = (rec.boosterCalls ?? 0) + 1;
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ points: [
      { text: 'The review is still the thing you keep going back to.', quote: 'I keep thinking about the review' },
      { text: 'Freezing in front of your manager is what you describe most.', quote: 'I froze again' }] }) }] } }] } });
  }
  if (u.includes('generateContent') && route.request().postData().includes("Void's thread finder")) {
    const said = JSON.parse(route.request().postData()).contents[0].parts[0].text; rec.threadCalls.push(said);
    const other = said.match(/Other cards:\n\[([^\]]+)\] \([^)]*\) Froze in the review/)?.[1];
    const threads = other ? [{ with: other, kind: 'pattern', label: 'same pattern: manager',
      reason: 'Both come back to her manager: "replaying what my manager said" and "My manager made the review go badly".',
      quotes: { new: 'replaying what my manager said', other: 'My manager made the review go badly' } }] : [];
    return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ threads }) }] } }] } });
  }
  if (u.includes('generateContent')) return route.fulfill({ json: { candidates: [{ content: { parts: [{ text: JSON.stringify({ reply: 'Which part of that review is still with you? And how did your body feel?',
    flags: { overthinking: true, moment: route.request().postData().includes('school recital') } }) }] } }] } });
  return route.fulfill({ json: { models: [] } });
});
}

/** First-time setup: age, passphrase, therapy answer, provider and key. These taps are setup, not part of any story goal. */
export async function firstTimeSetup(page) {
await page.goto(URL_);
await page.getByText('Get started').click(); await page.getByText("Yes, I'm 18 or older").click();
await page.getByLabel('Passphrase', { exact: true }).fill('correct horse battery'); await page.getByLabel('Type it again').fill('correct horse battery');
await page.getByText('Continue').click(); await page.getByText('Not right now').click(); await page.getByText('Continue').click();
await page.getByText('Google Gemini (free, for trying only)').click();
await page.getByLabel('Your key').fill('AIza' + 'x'.repeat(35)); await page.getByText('Check my key').click();
await page.getByText('Continue').click(); await page.getByText('Start', { exact: true }).click();
}

/**
 * Counts what a person has to do: every click and every Enter, Tab or Escape press. Typing words is not counted,
 * because writing is the user's own content, not manual work. Call before page.goto.
 */
export async function countTaps(page) {
  await page.addInitScript(() => {
    window.__taps = 0;
    addEventListener('click', (e) => { if (e.isTrusted) window.__taps++; }, true);
    addEventListener('keydown', (e) => { if (e.isTrusted && ['Enter', 'Tab', 'Escape'].includes(e.key)) window.__taps++; }, true);
  });
  return () => page.evaluate(() => window.__taps);
}
