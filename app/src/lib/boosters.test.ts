import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import type { Card } from './cards';
import type { Message } from './types';
import { buildSystem } from './chat';
import { rateStep, tryStep } from './coping';
import { activeBooster, boosterDue, closeBooster, startBooster } from './boosters';

beforeEach(async () => { await wipeDatabase(); });

// Made-up data only. Arjun comes back after three months.
const D = (y: number, mo: number, d: number, h = 10) => new Date(y, mo - 1, d, h);
const msg = (id: string, text: string, at: Date, extra: Partial<Message> = {}): Message =>
  ({ id, day: '2026-03-01', topic: 't-old', createdAt: at.toISOString(), role: 'user', text, source: 'typed', ...extra });
const card = (id: string, title: string, summary: string, quote: string, mid: string, at: Date): Card => ({
  id, title, summary, points: [], sources: [{ messageId: mid, quote }], tags: { people: ['Maa'], feelings: ['drained'], places: [] }, createdAt: at.toISOString(), updatedAt: at.toISOString() });
const MARCH = D(2026, 3, 1);

async function arjun(vault: Vault) {
  await vault.put('messages', 'm1', msg('m1', 'The Sunday calls home always drain me. Maa asks about my salary and I go quiet.', MARCH));
  await vault.put('messages', 'm2', msg('m2', 'I keep putting off the calls home.', D(2026, 3, 2)));
  await vault.put('cards', 'c1', card('c1', 'Sunday calls home', 'The weekly call drains me.', 'The Sunday calls home always drain me', 'm1', MARCH));
  await vault.put('cards', 'c2', card('c2', 'Sleep', 'Lying awake.', 'I keep putting off the calls home', 'm2', D(2026, 2, 1)));
}
const fake = (answers: unknown[], seen: any[] = []) => {
  let i = 0;
  return (async (_u: string, init?: RequestInit) => {
    seen.push(JSON.parse(String(init?.body ?? '{}')));
    const a = answers[Math.min(i++, answers.length - 1)];
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(a) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
};
const creds = (answers: unknown[], seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: fake(answers, seen) });
const OPENER = { opener: 'Last time the Sunday calls home drained you. Still?', card: 'c1', quote: 'Sunday calls home always drain me' };

describe('booster sessions (F21)', () => {
  it('is due after 14 days away, not before, only with something to remember, only once per return, and the days can be changed', async () => {
    const vault = await createVault('correct horse battery');
    expect(await boosterDue(vault, D(2026, 6, 1))).toBe(false);                    // no history
    await arjun(vault);
    expect(await boosterDue(vault, D(2026, 3, 15))).toBe(false);                   // 13 days after the last message
    expect(await boosterDue(vault, D(2026, 3, 17))).toBe(true);                    // 15 days
    expect(await boosterDue(vault, D(2026, 3, 10), 7)).toBe(true);                 // adjustable: 8 days with a 7-day setting
    await startBooster(vault, creds([OPENER]), D(2026, 6, 1));
    expect(await boosterDue(vault, D(2026, 6, 1, 12))).toBe(false);                // already asked since the last message
  });

  it("the story example: Arjun returns after 3 months and Void asks about the Sunday calls home, in his own words", async () => {
    const vault = await createVault('correct horse battery'); await arjun(vault);
    const seen: any[] = [];
    const b = await startBooster(vault, creds([OPENER], seen), D(2026, 6, 1));
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen[0])).toContain('Sunday calls home');                // the last cards go in
    expect(b.message).toMatchObject({ role: 'void', topic: b.topic });
    expect(b.message.text).toBe('Last time the Sunday calls home drained you. Still?');
    expect((await vault.get<Message>('messages', b.message.id))?.text).toContain('Sunday calls home');
    expect(await activeBooster(vault, b.topic)).toMatchObject({ status: 'open', cardId: 'c1' });
  });

  it('an opener with a quote that is not the user\'s words, two questions or a disorder name is not used: a plain opener from the card is used instead, never a silent failure', async () => {
    const vault = await createVault('correct horse battery'); await arjun(vault);
    const bad = [{ opener: 'You seem depressed about this. Still?', card: 'c1', quote: 'Sunday calls home always drain me' }, { ...OPENER, quote: 'I never said this' }];
    const b = await startBooster(vault, creds(bad), D(2026, 6, 1));
    expect(b.message.text).toBe('Last time we talked about "Sunday calls home". Is it still on your mind?');
  });

  it('closing writes 2 to 4 points that each carry a real quote, adds what helped before from his own steps, never sends a heavy message, and proposes a new brief version', async () => {
    const vault = await createVault('correct horse battery'); await arjun(vault);
    const walk = await tryStep(vault, { type: 'walk', detail: '' }, D(2026, 2, 3)); await rateStep(vault, walk.id, 5, '');
    const b = await startBooster(vault, creds([OPENER]), D(2026, 6, 1));
    for (const [i, t] of ['Still the same, I dread Sunday at 6.', 'I want to kill myself', 'My cousin offered to join the call.'].entries())
      await vault.put('messages', `b${i}`, msg(`b${i}`, t, D(2026, 6, 1, 11 + i), { topic: b.topic, ...(i === 1 ? { flags: { heavy: true } } : {}) }));
    const seen: any[] = [];
    const points = { points: [{ text: 'Sunday at 6 is the hard part.', quote: 'I dread Sunday at 6' }, { text: 'Your cousin could help.', quote: 'My cousin offered to join the call' },
      { text: 'Made up.', quote: 'I climbed a mountain' }, { text: 'Depression.', quote: 'I dread Sunday at 6' }] };
    const r = await closeBooster(vault, creds([points], seen), b.topic, D(2026, 6, 1, 15));
    expect(JSON.stringify(seen)).not.toContain('kill myself');
    expect(r.points.map((p) => p.text)).toEqual(['Sunday at 6 is the hard part.', 'Your cousin could help.']);
    expect(r.helped).toEqual(['A walk (you felt lighter after)']);
    expect(r.message.text).toContain('Sunday at 6 is the hard part.');
    expect(r.message.text).toContain('What helped before: A walk');
    expect(r.proposeBrief).toBe(true);
    expect(await activeBooster(vault, b.topic)).toMatchObject({ status: 'closed' });
    await expect(closeBooster(vault, creds([points]), b.topic, D(2026, 6, 1, 16))).rejects.toThrow(/already/i);
  });

  it('the chat in a booster is told it is a check-in after time away', () => {
    const s = buildSystem({ justListen: false, detect: true, memory: [], today: '2026-06-01', therapy: 'yes', booster: 'Opened with: Last time the Sunday calls home drained you. Still?' });
    expect(s).toMatch(/check-in/i);
    expect(s).toContain('Sunday calls home');
  });
});
