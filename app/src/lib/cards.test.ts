import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import { cardRunDue, deleteCard, dismissProposal, extractCards, keepProposal, mergeProposalInto, pendingMessages, updateCard, type Card, type CardProposal } from './cards';
import { listActivity } from './activity';
import { undoActivity } from './undo';
import type { Message } from './types';

beforeEach(async () => { await wipeDatabase(); });

// Made-up messages only.
const msg = (id: string, text: string, extra: Partial<Message> = {}): Message =>
  ({ id, day: '2026-11-28', topic: 't1', createdAt: `2026-11-28T10:00:0${id.slice(-1)}.000Z`, role: 'user', text, source: 'typed', ...extra });

async function seed(vault: Vault, ms: Message[]) { for (const m of ms) await vault.put('messages', m.id, m); }

function geminiFake(answer: unknown, seen: any[] = []) {
  return (async (_url: string, init?: RequestInit) => {
    seen.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}
const creds = (answer: unknown, seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: geminiFake(answer, seen) });

const SESSION = [
  msg('m1', 'My manager moved the review again and I froze when he asked about the numbers.'),
  msg('m2', 'Which part of that is still with you?', { role: 'void' }),
  msg('m3', 'That I could not say anything. And I barely slept after.'),
];

describe('cards (F9)', () => {
  it('every card links back to the exact messages it came from, and no card is created without a Keep', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    const seen: any[] = [];
    const answer = { cards: [
      { kind: 'new', title: 'Froze in the review', summary: 'The manager moved the review and asked about the numbers.', points: ['I froze', 'barely slept after'],
        sources: [{ id: 'm1', quote: 'I froze when he asked about the numbers' }, { id: 'm3', quote: 'I barely slept after' }],
        tags: { people: ['manager'], feelings: ['froze'], places: ['work'] } },
      // Rejected by code: m9 does not exist.
      { kind: 'new', title: 'Made-up source', summary: 'x', points: [], sources: [{ id: 'm9', quote: 'anything' }], tags: {} },
      // Rejected by code: the quote is not in the user's words.
      { kind: 'new', title: 'Misquote', summary: 'x', points: [], sources: [{ id: 'm1', quote: 'I hate my job' }], tags: {} },
      // Rejected by code: a quote from Void's own message is not the user's words.
      { kind: 'new', title: 'Void words', summary: 'x', points: [], sources: [{ id: 'm2', quote: 'Which part of that is still with you' }], tags: {} },
    ] };

    const proposals = await extractCards(vault, creds(answer, seen), 't1');
    expect(seen).toHaveLength(1); // one call per session

    // Only the card with real sources survives the code checks, and it is only a proposal.
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ kind: 'new', status: 'proposed', title: 'Froze in the review',
      sources: [{ messageId: 'm1', quote: 'I froze when he asked about the numbers' }, { messageId: 'm3', quote: 'I barely slept after' }] });
    expect(await vault.list('cards')).toEqual([]); // no card without a Keep
    expect(await vault.list('proposals')).toHaveLength(1);

    // Every source of the kept card is a real user message whose text holds the quote.
    const card = await keepProposal(vault, proposals[0]);
    const cards = await vault.list<Card>('cards');
    expect(cards).toEqual([card]);
    const messages = new Map((await vault.list<Message>('messages')).map((m) => [m.id, m]));
    for (const s of card.sources) {
      const m = messages.get(s.messageId)!;
      expect(m.role).toBe('user');
      expect(m.text).toContain(s.quote);
    }
    expect(await vault.list('proposals')).toEqual([]);

    // The same messages are not proposed twice.
    expect((await pendingMessages(vault, 't1')).length).toBe(0);
    const again = await extractCards(vault, creds(answer, seen), 't1');
    expect(again).toEqual([]);
    expect(seen).toHaveLength(1);
  });

  it('Dismiss leaves no card, and Edit changes what is kept', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    const answer = { cards: [
      { kind: 'new', title: 'Review', summary: 'Froze.', points: ['froze'], sources: [{ id: 'm1', quote: 'I froze' }], tags: {} },
      { kind: 'new', title: 'Sleep', summary: 'Barely slept.', points: [], sources: [{ id: 'm3', quote: 'barely slept' }], tags: {} },
    ] };
    const [a, b] = await extractCards(vault, creds(answer), 't1');
    await dismissProposal(vault, b.id);
    const kept = await keepProposal(vault, a, { title: 'The moved review', summary: 'I froze on the numbers.', points: ['froze', 'numbers'] });
    expect(kept).toMatchObject({ title: 'The moved review', summary: 'I froze on the numbers.', points: ['froze', 'numbers'] });
    expect((await vault.list<Card>('cards')).map((c) => c.title)).toEqual(['The moved review']);
    expect(await vault.list('proposals')).toEqual([]);
  });

  it('an update to an existing card shows the change and applies it only on Keep; Merge adds a new card to an existing one', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    const [first] = await extractCards(vault, creds({ cards: [{ kind: 'new', title: 'Review', summary: 'Froze.', points: ['froze'], sources: [{ id: 'm1', quote: 'I froze' }], tags: { people: ['manager'] } }] }), 't1');
    const existing = await keepProposal(vault, first);

    await seed(vault, [msg('m4', 'The review got moved a third time today. Still no sleep.', { createdAt: '2026-11-28T11:00:04.000Z' })]);
    const seen: any[] = [];
    const [upd] = await extractCards(vault, creds({ cards: [{ kind: 'update', target: existing.id, title: 'Review keeps moving', summary: 'Moved three times.', points: ['moved a third time'],
      sources: [{ id: 'm4', quote: 'moved a third time' }], tags: { people: ['manager'] } }] }, seen), 't1');
    // The call was told about the existing card so it could propose an update.
    expect(JSON.stringify(seen[0])).toContain(existing.id);
    expect(upd).toMatchObject({ kind: 'update', targetIds: [existing.id] });
    expect((await vault.get<Card>('cards', existing.id))!.title).toBe('Review'); // not changed yet

    const after = await keepProposal(vault, upd);
    expect(after.id).toBe(existing.id);
    expect(after).toMatchObject({ title: 'Review keeps moving', points: ['froze', 'moved a third time'] });
    expect(after.sources.map((s) => s.messageId)).toEqual(['m1', 'm4']);

    // User's own Merge: a new proposal folded into an existing card keeps that card's title and adds the sources.
    await seed(vault, [msg('m5', 'Lay awake replaying the meeting.', { createdAt: '2026-11-28T12:00:05.000Z' })]);
    const [p] = await extractCards(vault, creds({ cards: [{ kind: 'new', title: 'Awake at night', summary: 'Replaying it.', points: ['replaying the meeting'], sources: [{ id: 'm5', quote: 'replaying the meeting' }], tags: {} }] }), 't1');
    const merged = await mergeProposalInto(vault, p, existing.id);
    expect(merged.title).toBe('Review keeps moving');
    expect(merged.sources.map((s) => s.messageId)).toEqual(['m1', 'm4', 'm5']);
    expect(await vault.list<Card>('cards')).toHaveLength(1);
  });

  it('an update whose target card does not exist is rejected by code', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    const out = await extractCards(vault, creds({ cards: [{ kind: 'update', target: 'c-nope', title: 'x', summary: 'x', points: [], sources: [{ id: 'm1', quote: 'I froze' }], tags: {} }] }), 't1');
    expect(out).toEqual([]);
  });

  it('heavy-moment messages are not sent for cards, and diagnosis words are rejected', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, [...SESSION, msg('m6', 'I want to die', { flags: { heavy: true } })]);
    const seen: any[] = [];
    const out = await extractCards(vault, creds({ cards: [
      { kind: 'new', title: 'Signs of depression', summary: 'x', points: [], sources: [{ id: 'm1', quote: 'I froze' }], tags: {} },
      { kind: 'new', title: 'x', summary: 'x', points: [], sources: [{ id: 'm6', quote: 'I want to die' }], tags: {} },
    ] }, seen), 't1');
    expect(JSON.stringify(seen[0])).not.toContain('I want to die');
    expect(out).toEqual([]);
    expect(await vault.list<CardProposal>('proposals')).toEqual([]);
  });
});

describe('automatic cards (C35)', () => {
  it('a rant makes cards with no tap, logged with an Undo; a heavy message is never sent; a merge still asks', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    const answer = { cards: [
      { kind: 'new', title: 'Review', summary: 'Froze.', points: ['froze'], sources: [{ id: 'm1', quote: 'I froze' }], tags: { people: ['manager'] } },
      { kind: 'new', title: 'Sleep', summary: 'Barely slept.', points: [], sources: [{ id: 'm3', quote: 'barely slept' }], tags: {} },
    ] };
    const left = await extractCards(vault, creds(answer), 't1', { auto: true });
    expect(left).toEqual([]);                                   // nothing waits for the user
    expect((await vault.list<Card>('cards')).map((c) => c.title).sort()).toEqual(['Review', 'Sleep']);
    expect(await vault.list('proposals')).toEqual([]);
    const log = await listActivity(vault);
    expect(log.map((a) => a.kind)).toEqual(['card-new', 'card-new']);

    // Undo removes the card and does not bring it back on the next run.
    const review = log.find((a) => a.text.includes('Review'))!;
    await undoActivity(vault, review);
    expect((await vault.list<Card>('cards')).map((c) => c.title)).toEqual(['Sleep']);
    expect((await extractCards(vault, creds(answer), 't1', { auto: true }))).toEqual([]);
    expect((await vault.list<Card>('cards')).map((c) => c.title)).toEqual(['Sleep']);
  });

  it('an automatic update can be undone, and the user can edit and delete a card', async () => {
    const vault = await createVault('correct horse battery');
    await seed(vault, SESSION);
    await extractCards(vault, creds({ cards: [{ kind: 'new', title: 'Review', summary: 'Froze.', points: ['froze'], sources: [{ id: 'm1', quote: 'I froze' }], tags: {} }] }), 't1', { auto: true });
    const [card] = await vault.list<Card>('cards');
    await seed(vault, [msg('m4', 'The review got moved a third time today.', { createdAt: '2026-11-28T11:00:04.000Z' })]);
    await extractCards(vault, creds({ cards: [{ kind: 'update', target: card.id, title: 'Review keeps moving', summary: 'Moved.', points: ['moved a third time'],
      sources: [{ id: 'm4', quote: 'moved a third time' }], tags: {} }] }), 't1', { auto: true });
    expect((await vault.get<Card>('cards', card.id))!.title).toBe('Review keeps moving');
    const upd = (await listActivity(vault)).find((a) => a.kind === 'card-update')!;
    await undoActivity(vault, upd);
    expect(await vault.get<Card>('cards', card.id)).toMatchObject({ title: 'Review', points: ['froze'] });

    await updateCard(vault, card.id, { title: 'My own title', summary: 'Mine.', points: ['a', ''] });
    expect(await vault.get<Card>('cards', card.id)).toMatchObject({ title: 'My own title', points: ['a'] });
    await deleteCard(vault, card.id);
    expect(await vault.list('cards')).toEqual([]);
  });
});

describe('when the card job runs mid-talk (C40)', () => {
  const m = (role: 'user' | 'void', text: string, heavy = false) => ({ role, text, flags: heavy ? { heavy: true } : undefined });
  it('runs after a long message or when 3 messages are waiting, not after a short exchange or a long heavy message', () => {
    expect(cardRunDue([m('user', 'short'), m('void', 'ok')])).toBe(false);
    expect(cardRunDue([m('user', 'x'.repeat(200))])).toBe(true);
    expect(cardRunDue([m('user', 'a'), m('void', 'b'), m('user', 'c')])).toBe(true);
    expect(cardRunDue([m('user', 'x'.repeat(300), true)])).toBe(false);
    expect(cardRunDue([m('void', 'x'.repeat(300))])).toBe(false);
  });
});
