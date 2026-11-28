import { activityEvents, listActivity } from './activity';
import { undoActivity } from './undo';
import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import { checkCards, deleteCard, entities, keepProposal, type Card, type CardProposal } from './cards';
import { dismissThreadProposal, drawThread, keepThreadProposal, linkCard, linkPending, listThreadProposals, listThreads, pairKey, pickCandidates, removeThread, threadEvents, type Thread } from './threads';
import type { Message } from './types';

beforeEach(async () => { await wipeDatabase(); });

// Made-up story only: Meera, switching therapists, with a fight with her manager and trouble sleeping.
const msg = (id: string, text: string): Message => ({ id, day: '2026-11-20', topic: 't', createdAt: `2026-11-20T10:00:0${id.slice(-1)}.000Z`, role: 'user', text, source: 'typed' });
const MESSAGES = [
  msg('m1', 'My manager shouted at me in front of the whole team today, and I just stood there.'),
  msg('m2', 'I keep lying awake at 3 am replaying what my manager said.'),
];
const proposal = (id: string, over: Partial<CardProposal>): CardProposal => ({
  id, kind: 'new', status: 'proposed', targetIds: [], topic: 't', createdAt: '2026-11-20T10:00:00.000Z',
  title: '', summary: '', points: [], sources: [], tags: { people: [], feelings: [], places: [] }, ...over,
});
const FIGHT = proposal('p1', { title: 'The fight with my manager', summary: 'My manager shouted at me in front of the whole team.', points: ['I just stood there'],
  sources: [{ messageId: 'm1', quote: 'My manager shouted at me in front of the whole team today' }], tags: { people: ['manager'], feelings: ['small'], places: ['work'] }, who: [{ name: 'Raj', role: 'manager', span: 'old job, 2025 to 2026' }] });
const SLEEP = proposal('p2', { title: "Can't sleep", summary: 'Lying awake at 3 am most nights.', points: ['replaying what my manager said'],
  sources: [{ messageId: 'm2', quote: 'I keep lying awake at 3 am replaying what my manager said' }], tags: { people: ['manager'], feelings: ['restless'], places: ['home'] }, who: [{ name: 'Raj', role: 'manager', span: 'old job, 2025 to 2026' }] });

function geminiFake(answer: (sent: string) => unknown, seen: string[] = []) {
  return (async (url: string, init?: RequestInit) => {
    if (String(url).includes('batchEmbedContents')) throw new Error('no embeddings expected here');
    const body = JSON.parse(String(init?.body ?? '{}'));
    const sent = JSON.stringify(body); seen.push(sent);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer(sent)) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const creds = (answer: (sent: string) => unknown, seen: string[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: geminiFake(answer, seen) });

async function seed(vault: Vault) { for (const m of MESSAGES) await vault.put('messages', m.id, m); }

describe('threads (F10)', () => {
  it("the story example: Meera's manager fight and her sleep trouble get linked, with the reason shown on the thread", async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const seen: string[] = [];
    // The fight is kept first: there is nothing to link it to yet, so no AI call.
    const fight = await keepProposal(vault, FIGHT);
    expect(await linkCard(vault, creds(() => ({ threads: [] }), seen), fight.id)).toEqual([]);
    expect(seen).toHaveLength(0);

    const sleep = await keepProposal(vault, SLEEP);
    const answer = (sent: string) => {
      expect(sent).toContain(fight.id); // the existing card was offered as a candidate
      return { threads: [
        { with: fight.id, kind: 'person', label: 'same person: manager', reason: 'Both are about her manager: "replaying what my manager said" and "My manager shouted at me".',
          quotes: { new: 'replaying what my manager said', other: 'My manager shouted at me' } },
        // Rejected by code: not a card that was sent.
        { with: 'c-nope', kind: 'feeling', label: 'x', reason: 'x', quotes: { new: 'lying awake', other: 'x' } },
        // Rejected by code: the quote is not in the other card.
        { with: fight.id, kind: 'feeling', label: 'anger', reason: 'x', quotes: { new: 'Lying awake', other: 'I was furious' } },
        // Rejected by code: diagnosis words.
        { with: fight.id, kind: 'pattern', label: 'signs of anxiety disorder', reason: 'x', quotes: { new: 'Lying awake', other: 'I just stood there' } },
      ] };
    };
    const proposals = await linkCard(vault, creds(answer, seen), sleep.id);
    expect(seen).toHaveLength(1); // one small call per kept card

    // Only the checked link survives, and it is only a proposal until the user keeps it.
    expect(proposals).toHaveLength(1);
    expect(await listThreads(vault)).toEqual([]);
    expect(await listThreadProposals(vault)).toHaveLength(1);
    const thread = await keepThreadProposal(vault, proposals[0]);

    const [saved] = await listThreads(vault);
    expect(saved).toEqual(thread);
    expect(new Set([saved.a, saved.b])).toEqual(new Set([fight.id, sleep.id]));
    expect(saved).toMatchObject({ label: 'same person: manager', kind: 'person', by: 'void' });
    expect(saved.reason).toContain('manager');
    // The reason quotes both cards, word for word.
    const cards = new Map((await vault.list<Card>('cards')).map((c) => [c.id, c]));
    const text = (c: Card) => [c.title, c.summary, ...c.points, ...c.sources.map((s) => s.quote)].join('\n');
    expect(text(cards.get(saved.a)!)).toContain(saved.quotes[0]);
    expect(text(cards.get(saved.b)!)).toContain(saved.quotes[1]);
    expect(await listThreadProposals(vault)).toEqual([]);

    // The same pair is not judged again while neither card changes.
    expect(await linkCard(vault, creds(() => ({ threads: [] }), seen), sleep.id)).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it('a card made with a key is linked on its own: the thread is made, logged, and can be undone', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const fight = await keepProposal(vault, FIGHT);
    const done = new Promise((r) => activityEvents.addEventListener('change', r, { once: true }));
    await keepProposal(vault, SLEEP, undefined, creds(() => ({ threads: [{ with: fight.id, kind: 'person', label: 'same person: manager', reason: 'r',
      quotes: { new: 'what my manager said', other: 'My manager shouted' } }] })));
    await done;
    // Automatic (C35): no proposal waits, the thread exists, and the activity log holds an Undo for it.
    expect(await listThreadProposals(vault)).toEqual([]);
    const [t] = await listThreads(vault);
    expect(t.label).toBe('same person: manager');
    const [a] = await listActivity(vault);
    expect(a).toMatchObject({ kind: 'thread-new', threadId: t.id });
    await undoActivity(vault, a);
    expect(await listThreads(vault)).toEqual([]);
    expect(await listActivity(vault)).toEqual([]);
    // Undo means the pair is not linked again.
    expect(await vault.get('threadDismissed', pairKey(t.a, t.b))).toBeTruthy();
  });

  it('a failed run when the Board opens is reported to the tray and leaves the card pending', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    await keepProposal(vault, FIGHT); const sleep = await keepProposal(vault, SLEEP); // kept with no key: never linked
    let failed = 0; const onFail = () => failed++;
    threadEvents.addEventListener('failed', onFail);
    const down = { provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch };
    await expect(linkPending(vault, down)).rejects.toThrow();
    threadEvents.removeEventListener('failed', onFail);
    expect(failed).toBe(1);
    // Nothing was marked done, so the next open tries again and succeeds.
    await linkPending(vault, creds(() => ({ threads: [] })));
    expect(await vault.get('linkRuns', sleep.id)).toBeTruthy();
  });

  it('the user draws their own thread with no AI call, and can remove it', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const a = await keepProposal(vault, FIGHT), b = await keepProposal(vault, SLEEP);
    const t = await drawThread(vault, a.id, b.id, 'both keep me up');
    expect(t).toMatchObject({ by: 'user', label: 'both keep me up', kind: 'own' });
    expect((await listThreads(vault)).map((x) => x.id)).toEqual([t.id]);
    await expect(drawThread(vault, a.id, a.id, 'self')).rejects.toThrow();
    await removeThread(vault, t.id);
    expect(await listThreads(vault)).toEqual([]);
  });

  it('a dismissed thread is not proposed again for the same pair', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const a = await keepProposal(vault, FIGHT), b = await keepProposal(vault, SLEEP);
    const answer = () => ({ threads: [{ with: a.id, kind: 'person', label: 'manager', reason: 'r', quotes: { new: 'Lying awake', other: 'My manager shouted' } }] });
    const [p] = await linkCard(vault, creds(answer), b.id);
    await dismissThreadProposal(vault, p.id);
    // New material changes the card, so the pair would be judged again, except that the user dismissed it.
    const changed = { ...(await vault.get<Card>('cards', b.id))!, updatedAt: '2026-12-01T00:00:00.000Z' };
    await vault.put('cards', b.id, changed);
    expect(await pickCandidates(vault, null, changed)).toEqual([]);
  });

  it('picks at most 5 candidates, the most similar first, without embeddings', async () => {
    const vault = await createVault('correct horse battery');
    const card = (id: string, title: string, people: string[] = []): Card => ({ id, title, summary: title, points: [], sources: [],
      tags: { people, feelings: [], places: [] }, createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-20T10:00:00.000Z' });
    const base = card('c0', 'Lying awake replaying the manager', ['manager']);
    const others = [card('c1', 'Banana bread'), card('c2', 'Manager meeting', ['manager']), card('c3', 'Train tickets'), card('c4', 'Gym'),
      card('c5', 'Sister call'), card('c6', 'Awake at night replaying'), card('c7', 'New flat')];
    for (const c of [base, ...others]) await vault.put('cards', c.id, c);
    const picked = await pickCandidates(vault, null, base);
    expect(picked).toHaveLength(5);
    expect(picked.slice(0, 2).map((c) => c.id).sort()).toEqual(['c2', 'c6']);
  });

  it('when an AI merge folds two cards into one, their threads move to the card that stays', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const a = await keepProposal(vault, FIGHT), b = await keepProposal(vault, SLEEP);
    const c = await keepProposal(vault, proposal('p3', { title: 'Awake again', summary: 'Up at 3 am.', sources: [{ messageId: 'm2', quote: 'lying awake at 3 am' }] }));
    await drawThread(vault, a.id, c.id, 'work and sleep');
    await keepProposal(vault, proposal('p4', { kind: 'merge', targetIds: [b.id, c.id], title: 'Sleep', summary: 'Awake at 3 am.', sources: [{ messageId: 'm2', quote: 'lying awake' }] }));
    const [t] = await listThreads(vault) as Thread[];
    expect(new Set([t.a, t.b])).toEqual(new Set([a.id, b.id]));
  });
});

describe('deleting a card leaves nothing behind (C35)', () => {
  it('delete removes its threads, vectors and run marks; a card deleted while the thread job runs gets no thread', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const fight = await keepProposal(vault, FIGHT);
    const a = await keepProposal(vault, SLEEP);
    await drawThread(vault, fight.id, a.id, 'both');
    await vault.put('cardVectors', a.id, { id: a.id, updatedAt: a.updatedAt, vec: [1] });
    await vault.put('linkRuns', a.id, { id: a.id, updatedAt: a.updatedAt });
    await deleteCard(vault, a.id);
    expect(await listThreads(vault)).toEqual([]);
    expect(await vault.list('cardVectors')).toEqual([]);
    expect(await vault.get('linkRuns', a.id)).toBeFalsy();

    // The user undoes the new card while the job is still waiting for the AI.
    const b = await keepProposal(vault, SLEEP);
    let release!: () => void; const gate = new Promise<void>((r) => { release = r; });
    const slow = { provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: (async () => {
      await gate;
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ threads: [{ with: fight.id, kind: 'person', label: 'same person: manager', reason: 'r',
        quotes: { new: 'what my manager said', other: 'My manager shouted' } }] }) }] } }] }), { status: 200 });
    }) as unknown as typeof fetch };
    const job = linkCard(vault, slow, b.id, { auto: true });
    await new Promise((r) => setTimeout(r, 20));
    await deleteCard(vault, b.id);
    release();
    expect(await job).toEqual([]);
    expect(await listThreads(vault)).toEqual([]);
    expect(await listActivity(vault)).toEqual([]);
    expect(await vault.get('linkRuns', b.id)).toBeFalsy();
  });
});

describe('a new manager is a new person (Vikram: do not overfit to one manager)', () => {
  it('a year later, Priya is not linked to Raj as the same person, but the repeated dread is a pattern', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault);
    const raj = await keepProposal(vault, FIGHT);
    const priyaNew = await keepProposal(vault, proposal('p9', { createdAt: '2027-11-20T10:00:00.000Z', title: 'Dread before reviews with Priya',
      summary: 'My new manager Priya has a review on Friday and my stomach drops.', points: ['stomach drops'],
      sources: [{ messageId: 'm1', quote: 'My manager shouted at me' }], tags: { people: ['manager'], feelings: ['dread'], places: ['work'] },
      who: [{ name: 'Priya', role: 'manager', span: 'new job, now' }] }));
    const priya = { ...priyaNew, createdAt: '2027-11-20T10:00:00.000Z' }; // a year later
    await vault.put('cards', priya.id, priya);
    const seen: string[] = [];
    const answer = () => ({ threads: [
      { with: raj.id, kind: 'person', label: 'same manager', reason: 'Both are about a manager.', quotes: { new: 'My new manager Priya', other: 'My manager shouted' } },
    ] });
    // Same role word is not the same person: the link is dropped by the code check.
    expect(await linkCard(vault, creds(answer, seen), priya.id)).toEqual([]);
    expect(await listThreads(vault)).toEqual([]);
    // The same repeated feeling across two people and a year is allowed as a pattern, and the call was told each card's date and person.
    const pattern = () => ({ threads: [{ with: raj.id, kind: 'pattern', label: 'dread before being judged', reason: 'Standing frozen with Raj, and dread before the review with Priya.',
      quotes: { new: 'my stomach drops', other: 'I just stood there' } }] });
    await vault.remove('threadJudged', pairKey(raj.id, priya.id));
    const made = await linkCard(vault, creds(pattern, seen), priya.id);
    expect(made.map((p) => p.kind)).toEqual(['pattern']);
    expect(seen.at(-1)).toContain('2027-11-20');
    expect(seen.at(-1)).toContain('Raj (manager, old job, 2025 to 2026)');
  });

  it('a role word is not a person, and a name must be said as a whole word', () => {
    const said = 'my manager shouted at me. priya came later. rajesh was there. the device broke.';
    const who = [{ name: 'manager', role: 'manager', span: '' }, { name: 'Dev', role: 'friend', span: '' }, { name: 'Raj', role: 'x', span: '' }, { name: 'Priya', role: 'manager', span: 'now' }];
    expect(entities(who, said).map((e) => e.name)).toEqual(['Priya']); // not "Dev" from "device", not "Raj" from "Rajesh"
  });

  it('who goes through the real card check: an invented name is dropped, a said name is kept', () => {
    const m = { id: 'm9', day: '2027-11-20', topic: 't', createdAt: '2027-11-20T10:00:00.000Z', role: 'user' as const, text: 'My new manager Priya has a review on Friday and my stomach drops.', source: 'typed' as const };
    const ok = checkCards({ cards: [{ kind: 'new', title: 'Dread before review', summary: 'Stomach drops.', points: [], sources: [{ id: 'm9', quote: 'my stomach drops' }], tags: {},
      who: [{ name: 'Priya', role: 'manager', span: 'now' }, { name: 'Raj', role: 'manager', span: 'old' }] }] }, new Map([['m9', m]]), new Set());
    expect(ok![0].who!.map((w) => w.name)).toEqual(['Priya']);
  });

  it('a year-old card ranks a little lower than a recent one with the same words, but can still be found', async () => {
    const vault = await createVault('correct horse battery');
    const mk = (id: string, createdAt: string): Card => ({ id, title: 'dread before reviews', summary: 'dread before the review', points: [], sources: [], tags: { people: [], feelings: [], places: [] }, createdAt, updatedAt: createdAt });
    const now = mk('now', '2027-11-20T00:00:00.000Z'), recent = mk('recent', '2027-11-01T00:00:00.000Z'), old = mk('old', '2026-11-01T00:00:00.000Z');
    const fillers = [1, 2, 3, 4].map((i) => ({ ...mk(`f${i}`, '2027-10-01T00:00:00.000Z'), title: `other ${i}`, summary: `unrelated ${i}` }));
    for (const c of [now, recent, old, ...fillers]) await vault.put('cards', c.id, c);
    const picked = (await pickCandidates(vault, null, now)).map((c) => c.id);
    expect(picked.indexOf('recent')).toBeLessThan(picked.indexOf('old'));
    expect(picked).toContain('old');
  });
});
