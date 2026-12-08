import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import type { Card } from './cards';
import type { Message } from './types';
import {
  chaptersDue, createChapter, createEpisode, deleteChapter, dismissChapterProposal, keepChapterProposal, listChapters, listChapterProposals,
  listEpisodes, mergeChapters, moveChapter, proposeChapters, renameChapter, renameEpisode, setEpisodeCards, deleteEpisode,
} from './chapters';

beforeEach(async () => { await wipeDatabase(); });

// Made-up data only.
const msg = (id: string, text: string): Message => ({ id, day: '2026-11-01', topic: 't1', createdAt: '2026-11-01T10:0' + id.slice(-1) + ':00.000Z', role: 'user', text, source: 'typed' });
const MSGS = [msg('m1', 'I always say yes even when I do not want to, and then I resent it.'), msg('m2', 'Dinner at home was tense again, my sister left early.'),
  msg('m3', 'I froze in the review.'), msg('m4', 'I keep lying awake at 3 am.'), msg('m5', 'My manager moved the review again.')];
const card = (n: number, title: string, quote: string): Card => ({
  id: `c${n}`, title, summary: title + ' summary.', points: [], sources: [{ messageId: `m${n}`, quote }],
  tags: { people: [], feelings: [], places: [] }, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
});
const CARDS = [card(1, 'Saying yes', 'I always say yes even when I do not want to'), card(2, 'Tense dinners', 'Dinner at home was tense again'),
  card(3, 'Froze in the review', 'I froze in the review'), card(4, "Can't sleep", 'I keep lying awake at 3 am'), card(5, 'Review moved', 'My manager moved the review again')];
async function seed(vault: Vault, n = 5) {
  for (const m of MSGS) await vault.put('messages', m.id, m);
  for (const c of CARDS.slice(0, n)) await vault.put('cards', c.id, c);
}
function fake(answer: unknown, seen: any[] = []) {
  return (async (_u: string, init?: RequestInit) => {
    seen.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const creds = (a: unknown, seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: fake(a, seen) });
const ch = (name: string, quote: string, cards: string[], selfClaimed = false, episodes: { name: string; cards: string[] }[] = []) => ({ name, quote, cards, selfClaimed, episodes });

const GOOD = { chapters: [
  ch('Saying yes', 'I always say yes even when I do not want to', ['c1'], true),
  ch('Familia', 'Dinner at home was tense again', ['c2'], false, [{ name: 'Childhood', cards: ['c2'] }]),
  ch('Work', 'I froze in the review', ['c3', 'c5']),
] };

describe('chapters (F13)', () => {
  it('proposes chapters with a real quote each; invented quotes, unknown cards and diagnosis words are dropped, and nothing is a chapter until Keep', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    const seen: any[] = [];
    const bad = { chapters: [...GOOD.chapters,
      ch('Hidden anger', 'I never said this at all', ['c1'], true),
      ch('Ghost', 'I froze in the review', ['c9']),
      ch('My depression', 'I keep lying awake at 3 am', ['c4'])] };
    const props = await proposeChapters(vault, creds(bad, seen));
    expect(seen).toHaveLength(1);
    expect(props.map((p) => p.name)).toEqual(['Saying yes', 'Familia', 'Work']);
    expect(props.every((p) => p.quote.length > 0)).toBe(true);
    expect(props[0].selfClaimed).toBe(true);
    expect(await listChapters(vault)).toHaveLength(0);       // nothing appears until Keep
    expect(await listChapterProposals(vault)).toHaveLength(3);
    expect(seen[0].systemInstruction.parts[0].text).toContain('Saying yes');   // the cards go to the job
  });

  it('a self-claimed label whose quote is not the user\'s own words is dropped, and Void\'s words never count', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    await vault.put('messages', 'v1', { ...msg('m6', 'You seem to be a people pleaser.'), id: 'v1', role: 'void' });
    const props = await proposeChapters(vault, creds({ chapters: [ch('People pleasing', 'You seem to be a people pleaser', ['c1'], true), ch('Work', 'I froze in the review', ['c3'])] }));
    expect(props.map((p) => p.name)).toEqual(['Work']);
  });

  it('Keep makes the chapter and its episodes with the cards; Dismiss removes the proposal and it is not proposed again', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    const props = await proposeChapters(vault, creds(GOOD));
    const fam = props.find((p) => p.name === 'Familia')!;
    const kept = await keepChapterProposal(vault, fam);
    expect(kept.name).toBe('Familia');
    const eps = await listEpisodes(vault, kept.id);
    expect(eps.map((e) => [e.name, e.cardIds])).toEqual([['Childhood', ['c2']]]);
    const work = props.find((p) => p.name === 'Work')!;
    const w = await keepChapterProposal(vault, work, { name: 'My work' });   // the user can rename while keeping
    expect(w.name).toBe('My work');
    expect((await listEpisodes(vault, w.id)).map((e) => e.cardIds)).toEqual([['c3', 'c5']]); // no episodes given: one episode holds them
    await dismissChapterProposal(vault, props.find((p) => p.name === 'Saying yes')!.id);
    expect(await listChapterProposals(vault)).toHaveLength(0);
    expect((await listChapters(vault)).map((c) => c.name)).toEqual(['Familia', 'My work']);
    const seen: any[] = [];
    // A second run does not offer a chapter the user already has or dismissed.
    const again = await proposeChapters(vault, creds(GOOD, seen));
    expect(again).toHaveLength(0);
  });

  it('is due at about 5 kept cards, or when new cards came since the last run', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault, 4);
    expect(await chaptersDue(vault)).toBe(false);
    await vault.put('cards', 'c5', CARDS[4]);
    expect(await chaptersDue(vault)).toBe(true);
    await proposeChapters(vault, creds(GOOD));
    expect(await chaptersDue(vault)).toBe(false);
    await vault.put('cards', 'c6', { ...CARDS[0], id: 'c6' });
    expect(await chaptersDue(vault)).toBe(true);
  });

  it('the user can create, rename, reorder, merge and delete chapters and episodes by hand (no AI)', async () => {
    const vault = await createVault('correct horse battery'); await seed(vault);
    const a = await createChapter(vault, 'Love life'); const b = await createChapter(vault, 'Family'); const c = await createChapter(vault, 'Work');
    expect((await listChapters(vault)).map((x) => x.name)).toEqual(['Love life', 'Family', 'Work']);
    await moveChapter(vault, c.id, -1);
    expect((await listChapters(vault)).map((x) => x.name)).toEqual(['Love life', 'Work', 'Family']);
    await renameChapter(vault, a.id, { name: 'Relationships', description: 'People close to me' });
    expect((await listChapters(vault))[0]).toMatchObject({ name: 'Relationships', description: 'People close to me' });
    const e1 = await createEpisode(vault, b.id, 'Ep1 Childhood'); const e2 = await createEpisode(vault, b.id, 'Ep2 Teen');
    await renameEpisode(vault, e2.id, 'Ep2 Tween');
    await setEpisodeCards(vault, e1.id, ['c2']);
    const f = await createEpisode(vault, c.id, 'Ep1 First job'); await setEpisodeCards(vault, f.id, ['c3']);
    // merging Work into Family moves its episodes and keeps every card
    const merged = await mergeChapters(vault, c.id, b.id);
    expect(merged.name).toBe('Family');
    expect((await listEpisodes(vault, b.id)).map((e) => e.name)).toEqual(['Ep1 Childhood', 'Ep2 Tween', 'Ep1 First job']);
    expect((await listChapters(vault)).map((x) => x.name)).toEqual(['Relationships', 'Family']);
    await deleteEpisode(vault, e2.id);
    expect((await listEpisodes(vault, b.id)).map((e) => e.name)).toEqual(['Ep1 Childhood', 'Ep1 First job']);
    await deleteChapter(vault, b.id);
    expect((await listChapters(vault)).map((x) => x.name)).toEqual(['Relationships']);
    expect(await listEpisodes(vault, b.id)).toHaveLength(0);
    expect(await vault.get('cards', 'c2')).toBeTruthy();       // deleting a chapter never deletes a card
  });

  it('needs cards first', async () => {
    const vault = await createVault('correct horse battery');
    await expect(proposeChapters(vault, creds(GOOD))).rejects.toThrow(/cards first/);
  });
});
