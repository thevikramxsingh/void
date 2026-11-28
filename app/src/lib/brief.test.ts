import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import { addLine, compareBriefs, editLine, generateBrief, listBriefs, NothingToWrite, removeLine } from './brief';
import type { Card } from './cards';

beforeEach(async () => { await wipeDatabase(); });

// Made-up cards only.
const card = (id: string, title: string, summary: string, quote: string): Card => ({
  id, title, summary, points: [], sources: [{ messageId: 'm1', quote }], tags: { people: [], feelings: [], places: [] }, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
});
async function seed(vault: Vault) {
  const cs = [card('c1', 'Froze in the review', 'My manager moved the review and I froze.', 'I froze when he asked about the numbers'),
    card('c2', "Can't sleep", 'Lying awake most nights.', 'I keep lying awake at 3 am')];
  for (const c of cs) await vault.put('cards', c.id, c);
}
function fake(answer: unknown, seen: any[] = []) {
  return (async (_u: string, init?: RequestInit) => {
    seen.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const creds = (a: unknown, seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: fake(a, seen) });
const line = (text: string, card: string, quote: string) => ({ text, card, quote });

const GOOD = {
  overview: [line('I freeze when my manager puts me on the spot, and I sleep badly.', 'c1', 'I froze when he asked about the numbers')],
  help: [line('I want to stop freezing in reviews.', 'c1', 'I froze')],
  situation: [line('My manager moved a review and asked about numbers.', 'c1', 'My manager moved the review'), line('I lie awake at night.', 'c2', 'I keep lying awake at 3 am')],
  task: [], action: [], result: [line('I still freeze.', 'c1', 'I froze')],
};

describe('brief (F11)', () => {
  it('writes a STAR brief where every line has a real quote; made-up lines and diagnosis words are dropped', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    const seen: any[] = [];
    const bad = { ...GOOD, action: [line('I am depressed.', 'c1', 'I froze'), line('Invented fact.', 'c1', 'I never said this'), line('Ghost card.', 'c9', 'I froze')] };
    const b = await generateBrief(vault, creds(bad, seen));
    expect(seen).toHaveLength(1);
    expect(b.version).toBe(1);
    expect(b.sections.situation.items).toHaveLength(2);
    expect(b.sections.action.items).toHaveLength(0);
    expect(Object.values(b.sections).flatMap((s) => s.items).every((i) => i.quote && i.cardId)).toBe(true);
    expect((await listBriefs(vault))).toHaveLength(1);
  });

  it('needs cards first, and fails plainly when nothing passes the checks', async () => {
    const vault = await createVault('correct horse battery');
    await expect(generateBrief(vault, creds(GOOD))).rejects.toBeInstanceOf(NothingToWrite);
    await seed(vault);
    await expect(generateBrief(vault, creds({ overview: [line('x', 'c9', 'y')] }))).rejects.toThrow(/couldn't do that/);
  });

  it('each version stands alone, edited sections are kept on regenerate, and untouched ones are rewritten', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    const v1 = await generateBrief(vault, creds(GOOD));
    let cur = await editLine(v1, 'help', v1.sections.help.items[0].id, 'I want help speaking up in reviews.', vault);
    cur = await removeLine(cur, 'result', cur.sections.result.items[0].id, vault);
    cur = await addLine(cur, 'task', 'Get through my next review.', vault);
    const next = { ...GOOD, help: [line('Something else.', 'c1', 'I froze')], situation: [line('A new situation line.', 'c1', 'My manager moved the review')] };
    const v2 = await generateBrief(vault, creds(next));
    expect(v2.version).toBe(2);
    expect(v2.sections.help.items.map((i) => i.text)).toEqual(['I want help speaking up in reviews.']);
    expect(v2.sections.help.edited).toBe(true);
    expect(v2.sections.result.items).toHaveLength(0);          // the user's removal stays
    expect(v2.sections.task.items.map((i) => i.text)).toEqual(['Get through my next review.']);
    expect(v2.sections.situation.items.map((i) => i.text)).toEqual(['A new situation line.']); // untouched: rewritten
    const all = await listBriefs(vault);
    expect(all.map((b) => b.version)).toEqual([2, 1]);
    expect(all[1].sections.help.items[0].text).toBe('I want help speaking up in reviews.'); // v1 holds the user's edit made while it was latest
    const d = compareBriefs(all[1], all[0]);
    expect(d.situation).toEqual({ added: ['A new situation line.'], gone: ['My manager moved a review and asked about numbers.', 'I lie awake at night.'] });
  });
});
