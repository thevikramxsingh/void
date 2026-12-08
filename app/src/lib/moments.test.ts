import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import type { Card } from './cards';
import type { Message } from './types';
import { createChapter, createEpisode, deleteEpisode } from './chapters';
import { addMention, createMoment, deleteMoment, draftMoment, listMoments, PALETTE, removeMention, updateMoment } from './moments';

beforeEach(async () => { await wipeDatabase(); });

// Made-up data only.
const msg = (id: string, text: string, extra: Partial<Message> = {}): Message => ({ id, day: '2026-11-01', topic: 't1', createdAt: `2026-11-01T10:0${id.slice(-1)}:00.000Z`, role: 'user', text, source: 'typed', ...extra });
const RECITAL = 'When I was nine I froze at the school recital and everyone was watching. I was terrified of disappointing my parents.';
const MSGS = [msg('m1', RECITAL, { flags: { moment: true } }), msg('m2', 'My manager asked about the numbers and I froze. I could not bear disappointing him.'), msg('m3', 'Lunch with my sister was fine.'),
  msg('m4', 'I do not want to talk about it, I want to kill myself', { flags: { heavy: true } })];
const card = (id: string, title: string, summary: string, mid: string, quote: string): Card => ({
  id, title, summary, points: [], sources: [{ messageId: mid, quote }], tags: { people: [], feelings: [], places: [] }, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z' });
const CARDS = [card('c1', 'Fear of disappointing my manager', 'I froze when he asked about the numbers, afraid of disappointing him.', 'm2', 'I could not bear disappointing him'),
  card('c2', 'Lunch with my sister', 'It was fine.', 'm3', 'Lunch with my sister was fine')];
async function seed(vault: Vault) {
  for (const m of MSGS) await vault.put('messages', m.id, m);
  for (const c of CARDS) await vault.put('cards', c.id, c);
  const ch = await createChapter(vault, 'Familia'); return createEpisode(vault, ch.id, 'Ep1 Childhood');
}
function fake(answer: unknown, seen: any[] = []) {
  return (async (_u: string, init?: RequestInit) => {
    seen.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const creds = (a: unknown, seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: fake(a, seen) });
const GOOD = { title: 'The school recital', what: 'I froze at the school recital at nine while everyone watched.', felt: 'Terrified of disappointing my parents.', wish: 'That someone had told me it was okay.',
  blame: '', color: PALETTE[2], emoji: '😶', sources: [{ id: 'm1', quote: 'I froze at the school recital' }, { id: 'm1', quote: 'terrified of disappointing my parents' }] };

describe('moments (F14)', () => {
  it('drafts a moment from the user\'s own words: what, felt, wish, blame, a colour and an emoji; every source quote is checked', async () => {
    const vault = await createVault('correct horse battery'); const ep = await seed(vault);
    const seen: any[] = [];
    const m = await draftMoment(vault, creds({ ...GOOD, sources: [...GOOD.sources, { id: 'm1', quote: 'a made-up sentence' }] }, seen), 'm1', ep.id);
    expect(seen).toHaveLength(1);
    expect(m).toMatchObject({ episodeId: ep.id, title: 'The school recital', emoji: '😶', color: PALETTE[2], blame: '' });
    expect(m.sources.map((s) => s.quote)).toEqual(['I froze at the school recital', 'terrified of disappointing my parents'].map((q) => expect.stringMatching(new RegExp(q, 'i'))));
    expect((await listMoments(vault, ep.id))).toHaveLength(1);
    // An unknown colour falls back to the palette; a blame the user never said is not kept.
    const m2 = await draftMoment(vault, creds({ ...GOOD, color: '#ff00ff', blame: 'my cruel teacher' }), 'm1', ep.id);
    expect(m2.color).toBe(PALETTE[0]); expect(m2.blame).toBe('');
  });

  it('the story example: the school recital moment links to the fear of disappointing the manager, and the user can remove or add links', async () => {
    const vault = await createVault('correct horse battery'); const ep = await seed(vault);
    const m = await draftMoment(vault, creds(GOOD), 'm1', ep.id);
    const kinds = m.mentions.map((x) => `${x.kind}:${x.id}`);
    expect(kinds).toContain('message:m1');           // where it came from
    expect(kinds).toContain('card:c1');              // fear of disappointing the manager
    expect(kinds).not.toContain('card:c2');          // an unrelated card is not linked
    const gone = await removeMention(vault, m.id, 'card', 'c1');
    expect(gone.mentions.some((x) => x.id === 'c1')).toBe(false);
    const edited = await updateMoment(vault, m.id, { felt: 'Terrified of disappointing my parents, again and again.' });
    expect(edited.mentions.some((x) => x.id === 'c1')).toBe(false);   // a link the user removed does not come back
    const back = await addMention(vault, m.id, 'card', 'c1');
    expect(back.mentions.some((x) => x.id === 'c1')).toBe(true);
  });

  it('a moment from a heavy message is never sent to the AI; diagnosis words and a missing real quote fail plainly', async () => {
    const vault = await createVault('correct horse battery'); const ep = await seed(vault);
    const seen: any[] = [];
    await expect(draftMoment(vault, creds(GOOD, seen), 'm4', ep.id)).rejects.toThrow(/step back|heavy|not/i);
    expect(seen).toHaveLength(0);
    await expect(draftMoment(vault, creds({ ...GOOD, felt: 'I think I had depression then.' }), 'm1', ep.id)).rejects.toThrow(/couldn't do that/);
    await expect(draftMoment(vault, creds({ ...GOOD, sources: [{ id: 'm1', quote: 'never said this' }] }), 'm1', ep.id)).rejects.toThrow(/couldn't do that/);
    // heavy messages are left out of the context of a normal one
    const s2: any[] = [];
    await draftMoment(vault, creds(GOOD, s2), 'm1', ep.id);
    expect(JSON.stringify(s2[0])).not.toContain('kill myself');
  });

  it('the user can write a moment by hand (no AI), edit it, and delete it; deleting an episode takes its moments', async () => {
    const vault = await createVault('correct horse battery'); const ep = await seed(vault);
    const m = await createMoment(vault, ep.id, { title: 'Moving schools', what: 'We moved and I lost my friends.', felt: 'Alone.', wish: 'To have said goodbye.', blame: 'my father', emoji: '🌧️', color: PALETTE[1], photo: 'data:image/png;base64,AAAA' });
    expect(m.sources).toEqual([]); expect(m.photo).toBe('data:image/png;base64,AAAA');
    const u = await updateMoment(vault, m.id, { what: 'We moved cities and I lost my friends.', blame: '' });
    expect(u.what).toContain('cities'); expect(u.blame).toBe('');
    await deleteMoment(vault, m.id);
    expect(await listMoments(vault, ep.id)).toHaveLength(0);
    await createMoment(vault, ep.id, { title: 'x', what: 'y', felt: '', wish: '', blame: '', emoji: '·', color: PALETTE[0] });
    await deleteEpisode(vault, ep.id);
    expect(await listMoments(vault)).toHaveLength(0);
  });
});
