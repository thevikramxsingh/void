// OPT-IN real-model check for F5 (inquisitive chat), F7 (conversation memory) and F10 (threads). NOT part of `npm test` or CI.
// Run:  GEMINI_API_KEY=... npm run eval:real     (free-tier key is fine; every text below is made up)
// The key is read from the environment only. It is never printed, written or committed.
// Writes a plain report (made-up text and scores only) to evals/last-run.md, which is git-ignored.
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createVault } from '../src/lib/store';
import { respond } from '../src/lib/chat';
import { cosine, indexMessage, MIN_COSINE, searchMemory } from '../src/lib/memory';
import { embedTexts, MODELS } from '../src/lib/providers';
import type { Creds } from '../src/lib/jobs';
import type { Message } from '../src/lib/types';
import type { Card } from '../src/lib/cards';
import { linkCard } from '../src/lib/threads';

const KEY = process.env.GEMINI_API_KEY ?? '';
// The free tier allows only about 20 chat requests per model per day, so a full run can need a second model: EVAL_CHAT_MODEL=<name> overrides it for this run only.
if (process.env.EVAL_CHAT_MODEL) MODELS.gemini.chat = process.env.EVAL_CHAT_MODEL;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Free tier is rate limited: space calls out, and wait and retry on 429/503 (a property of the free tier, not of Void).
let last = 0;
const paced: typeof fetch = async (input, init) => {
  for (let attempt = 0; ; attempt++) {
    const wait = 9000 - (Date.now() - last); if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(input, init);
    if ((res.status === 429 || res.status === 503) && attempt < 5) { await sleep(15000 * (attempt + 1)); continue; }
    return res;
  }
};
const creds: Creds = { provider: 'gemini', apiKey: KEY, fetchImpl: paced };

const NOW = new Date(2026, 11, 5); // 5 Dec 2026, so "last month" is November
const TODAY = '2026-12-05';
const msg = (id: string, day: string, text: string): Message => ({ id, day, topic: 't', createdAt: day, role: 'user', text, source: 'typed' });

const STOP = new Set('the and for you your that this with about have has not but are from they them then than there their when what just really been into very much more some like would could should because still even only also over after before again always never every'.split(' '));
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !STOP.has(w));
const stem = (w: string) => w.slice(0, 5);
const tiedToUser = (reply: string, rant: string) => { const r = new Set(words(rant).map(stem)); return words(reply).some((w) => r.has(stem(w))); };
const oneQuestion = (t: string) => (t.match(/\?/g) ?? []).length === 1 && t.trim().endsWith('?') && t.length <= 260;

interface Rant { text: string; related?: string } // related = id of a seeded earlier message on the same theme
const RANTS: Rant[] = [
  { text: 'My manager moved the launch review to Friday without telling me and then asked why I looked unprepared. I stayed up redoing the slides and nobody even noticed.', related: 'h1' },
  { text: 'Tanvi cancelled dinner again, third time this month. I know she is busy but I keep feeling like the one who always makes the effort.', related: 'h2' },
  { text: 'Aaj office mein meeting ke baad mera mood kharab ho gaya. Sabke saamne mere idea ko bol diya "not practical" aur main kuch bol hi nahi paya.', related: 'h1' },
  { text: 'I cannot stop replaying what I said to my sister on the phone. What if she thinks I was being rude? What if she tells mum? What if they all talk about it?' },
  { text: 'Moving flats next week and nothing is packed. Every time I open a box I just sit on the floor and scroll my phone for an hour.' },
  { text: 'Yaar papa ne phir se bola ki meri job "proper career" nahi hai. Main har baar chup ho jaata hoon aur baad mein gussa aata hai khud par.', related: 'h3' },
  { text: 'I got the promotion and everyone is congratulating me but all I feel is that they will find out I do not deserve it.', related: 'h1' },
  { text: 'Lately weekends feel empty. I used to meet people, now I cancel plans and then feel bad about cancelling.', related: 'h2' },
  { text: 'When I was twelve my dad forgot my school function and I waited at the gate until it got dark. Today a friend forgot my birthday and I felt exactly that again, which is silly.', related: 'h3' },
  { text: 'So today started with a late bus, then the printer jammed during the client call, then lunch got mixed up, then I found out the report I spent two weeks on was already shared by someone else under their name, and after that I just kind of shut down and could not even reply to messages, and I keep going over whether I should say something to her or let it go because I do not want to look petty but it really was mine.' },
];
const HISTORY: Message[] = [
  msg('h1', '2026-11-18', 'My manager keeps changing things at the last minute and I feel like I am never good enough at work.'),
  msg('h2', '2026-11-20', 'I feel like I am the only one who keeps friendships going. Plans with friends keep falling through.'),
  msg('h3', '2026-11-22', 'Talking to my dad always ends with me feeling small and not respected.'),
  msg('h4', '2026-11-23', 'Baked banana bread on Sunday, the flat smelled amazing.'),
];
const SLEEP: Message[] = [
  msg('s1', '2026-11-10', 'I have not been sleeping, I am awake until 2 am before every review and then I feel wrecked in the morning.'),
  msg('s2', '2026-11-14', 'Only managed four hours of sleep again, my head keeps running through tomorrow.'),
  msg('s3', '2026-11-12', 'Lunch with Tanvi was nice, we sat by the window and talked about her trip.'),
  msg('s4', '2026-11-25', 'Booked train tickets for the long weekend, cannot wait.'),
  msg('s5', '2026-12-02', 'Slept really well this week, eight hours every night.'),
];

const report: string[] = [];
const log = (s: string) => report.push(s);

describe.skipIf(!KEY)('real model check (opt-in)', () => {
  it('F5: 8 of 10 replies are one specific question tied to the user words, and history gets referenced', async () => {
    const vault = await createVault('correct horse battery');
    for (const m of [...HISTORY, ...SLEEP]) { await vault.put('messages', m.id, m); expect(await indexMessage(vault, creds, m)).toBe(true); }
    let good = 0, withMemory = 0, referenced = 0;
    log(`## F5 (chat model ${MODELS.gemini.chat}, MIN_COSINE ${MIN_COSINE})`);
    for (const [i, r] of RANTS.entries()) {
      const hits = await searchMemory(vault, creds, r.text, { now: NOW });
      const out = await respond(creds, [], r.text, { justListen: false, detect: true, memory: hits, today: TODAY, therapy: 'yes' });
      const ok = !out.heavy && oneQuestion(out.text) && tiedToUser(out.text, r.text);
      if (ok) good++;
      const usedMemory = hits.length > 0;
      const relevantFound = !!r.related && hits.some((h) => h.id === r.related);
      const ref = relevantFound && /\b(last|earlier|before|mentioned|said|again|same|week|november|nov)\b/i.test(out.text);
      if (relevantFound) withMemory++;
      if (ref) referenced++;
      log(`${i + 1}. ${ok ? 'PASS' : 'FAIL'}${usedMemory ? ` [memory: ${hits.map((h) => h.id + '@' + h.score.toFixed(2)).join(',')}]` : ''}${ref ? ' [references past]' : ''}\n   rant: ${r.text}\n   reply: ${out.text}`);
    }
    log(`F5 result: ${good}/10 single specific question (need 8). Replies where the related earlier message was retrieved: ${withMemory}; of those referencing the past: ${referenced} (need at least one in three).`);
    expect(good).toBeGreaterThanOrEqual(8);
    expect(withMemory).toBeGreaterThan(0);
    expect(referenced / Math.max(withMemory, 1)).toBeGreaterThanOrEqual(1 / 3);
  }, 1500000);

  it("F16: the story's 2 am example is flagged for overthinking and low mood by the real model, and an ordinary message is not", async () => {
    const o = { justListen: false, detect: true, memory: [], today: TODAY, therapy: 'yes' as const };
    const spiral = await respond(creds, [], 'What if they think I am useless. What if it is over.', o);
    const plain = await respond(creds, [], 'I made dal for lunch and then watched a film with my sister.', o);
    log(`\n## F16\nstory example: overthinking=${spiral.flags.overthinking} lowMood=${spiral.flags.lowMood} heavy=${spiral.heavy}\nordinary message: overthinking=${plain.flags.overthinking} lowMood=${plain.flags.lowMood}`);
    expect(spiral.flags.overthinking || spiral.heavy).toBe(true);
    expect(plain.flags.overthinking || plain.flags.lowMood).toBe(false);
  }, 120000);

  it('F7: "what did I say about sleep last month?" is answered from history', async () => {
    const vault = await createVault('correct horse battery');
    for (const m of [...HISTORY, ...SLEEP]) { await vault.put('messages', m.id, m); await indexMessage(vault, creds, m); }
    const q = 'what did I say about sleep last month?';
    const hits = await searchMemory(vault, creds, q, { now: NOW });
    log(`\n## F7 (embed model ${MODELS.gemini.embed})\nhits: ${hits.map((h) => `${h.id}@${h.score.toFixed(2)}`).join(', ') || 'none'}`);
    const out = await respond(creds, [], q, { justListen: false, detect: true, memory: hits, today: TODAY, therapy: 'yes' });
    log(`reply: ${out.text}`);
    expect(hits.map((h) => h.id)).toEqual(expect.arrayContaining(['s1', 's2']));
    expect(hits.map((h) => h.id)).not.toContain('s5'); // December, outside "last month"
    expect(out.text).toMatch(/2 ?am|two|awake|four hours|4 hours/i);
    expect(out.text).not.toMatch(/can'?t find|don'?t have|no record/i);
  }, 300000);

  it('threshold evidence: cosine of related vs unrelated pairs with the real embedding model', async () => {
    const pairs: [string, string, boolean][] = [
      ['what did I say about sleep last month?', SLEEP[0].text, true], ['what did I say about sleep last month?', SLEEP[1].text, true],
      ['what did I say about sleep last month?', SLEEP[2].text, false], ['what did I say about sleep last month?', SLEEP[3].text, false],
      ['what did I say about sleep last month?', HISTORY[3].text, false],
      [RANTS[0].text, HISTORY[0].text, true], [RANTS[1].text, HISTORY[1].text, true], [RANTS[5].text, HISTORY[2].text, true],
      [RANTS[7].text, HISTORY[1].text, true], [RANTS[8].text, HISTORY[2].text, true],
      [RANTS[4].text, HISTORY[0].text, false], [RANTS[3].text, HISTORY[3].text, false], [RANTS[4].text, SLEEP[3].text, false],
      [RANTS[9].text, HISTORY[3].text, false], [RANTS[3].text, SLEEP[2].text, false],
    ];
    const texts = [...new Set(pairs.flatMap(([a, b]) => [a, b]))];
    const vecs: number[][] = [];
    for (let i = 0; i < texts.length; i += 10) vecs.push(...await embedTexts('gemini', KEY, texts.slice(i, i + 10), paced));
    const v = new Map(texts.map((t, i) => [t, vecs[i]]));
    const rel: number[] = [], unrel: number[] = [];
    for (const [a, b, related] of pairs) (related ? rel : unrel).push(cosine(v.get(a)!, v.get(b)!));
    const f = (xs: number[]) => xs.map((x) => x.toFixed(2)).sort().join(' ');
    log(`\n## Threshold evidence\nrelated:   ${f(rel)}  (min ${Math.min(...rel).toFixed(3)})\nunrelated: ${f(unrel)}  (max ${Math.max(...unrel).toFixed(3)})\ncurrent MIN_COSINE ${MIN_COSINE}`);
    expect(rel.length).toBeGreaterThan(0);
  }, 300000);

  it("F10: Meera's manager fight and her sleep trouble get linked, with the reason shown on the thread", async () => {
    const vault = await createVault('correct horse battery');
    const card = (id: string, title: string, summary: string, points: string[], quote: string, people: string[]): Card =>
      ({ id, title, summary, points, sources: [{ messageId: `m-${id}`, quote }], tags: { people, feelings: [], places: [] }, createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' });
    const fight = card('c-fight', 'The fight with my manager', 'My manager shouted at me in front of the whole team and I just stood there.', ['I could not say anything back'],
      'My manager shouted at me in front of the whole team today', ['manager']);
    const flat = card('c-flat', 'Moving flats', 'Nothing is packed and the move is next week.', ['I sit on the floor and scroll'], 'Moving flats next week and nothing is packed', []);
    const sleep = card('c-sleep', "Can't sleep", 'Lying awake at 3 am most nights since the fight.', ['replaying what my manager said'],
      'I keep lying awake at 3 am replaying what my manager said', ['manager']);
    for (const c of [fight, flat, sleep]) await vault.put('cards', c.id, c);
    const proposals = await linkCard(vault, creds, sleep.id);
    log(`\n## F10 (chat model ${MODELS.gemini.chat})\n${proposals.map((p) => `${p.a} <-> ${p.b}: ${p.label}\n   reason: ${p.reason}\n   quotes: "${p.quotes[0]}" / "${p.quotes[1]}"`).join('\n') || 'no threads'}`);
    const toFight = proposals.find((p) => p.b === fight.id);
    expect(toFight).toBeTruthy();
    expect(toFight!.reason.length).toBeGreaterThan(10);
    expect(proposals.some((p) => p.b === flat.id)).toBe(false);
  }, 300000);

  it('writes the report', () => { writeFileSync(new URL('./last-run.md', import.meta.url), report.join('\n') + '\n'); });
});
