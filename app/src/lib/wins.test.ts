import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { extractCards } from './cards';
import { addWin, dismissWin, flashFor, flashText, keepWin, listWinProposals, listWins, pickWin } from './wins';
import type { Message } from './types';

beforeEach(async () => { await wipeDatabase(); });

// Made-up data only.
const msg = (id: string, text: string, extra: Partial<Message> = {}): Message =>
  ({ id, day: '2026-11-28', topic: 't1', createdAt: `2026-11-28T10:00:0${id.slice(-1)}.000Z`, role: 'user', text, source: 'typed', ...extra });
const fake = (answer: unknown, seen: any[] = []) => (async (_u: string, init?: RequestInit) => {
  seen.push(JSON.parse(String(init?.body ?? '{}')));
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
}) as unknown as typeof fetch;
const creds = (a: unknown, seen: any[] = []) => ({ provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: fake(a, seen) });
const D = (day: number, h = 12) => new Date(2026, 9, day, h);   // October 2026, local time

describe('wins (F18)', () => {
  it('the user adds a win by hand', async () => {
    const vault = await createVault('correct horse battery');
    const w = await addWin(vault, '  Called Mom  ', D(3));
    expect(w).toMatchObject({ text: 'Called Mom', source: 'user' });
    expect((await listWins(vault)).map((x) => x.text)).toEqual(['Called Mom']);
    expect(await addWin(vault, '   ', D(3))).toBeNull();
  });

  it('wins spotted in chat are only proposals with a real quote from the user, and become wins only when the user keeps them', async () => {
    const vault = await createVault('correct horse battery');
    for (const m of [msg('m1', 'I finally gave the presentation even though I was scared.'), msg('m2', 'Well done for doing that.', { role: 'void' }),
      msg('m3', 'I want to kill myself', { flags: { heavy: true } })]) await vault.put('messages', m.id, m);
    const seen: any[] = [];
    await extractCards(vault, creds({ cards: [], wins: [
      { text: 'Gave the presentation even though I was scared', source: 'm1', quote: 'gave the presentation even though I was scared' },
      { text: 'Made up', source: 'm1', quote: 'I climbed a mountain' },
      { text: 'Void said it', source: 'm2', quote: 'Well done for doing that' },
      { text: 'From a heavy message', source: 'm3', quote: 'I want to kill myself' },
      { text: 'Ghost message', source: 'm9', quote: 'anything' },
    ] }, seen), 't1');
    expect(JSON.stringify(seen)).not.toContain('kill myself');            // a heavy moment is never sent
    const props = await listWinProposals(vault);
    expect(props.map((p) => p.text)).toEqual(['Gave the presentation even though I was scared']);
    expect(props[0].quote).toBe('gave the presentation even though I was scared');
    expect(await listWins(vault)).toHaveLength(0);                         // nothing is a win until Keep
    const kept = await keepWin(vault, props[0], 'Gave that presentation even though I was scared');
    expect(kept).toMatchObject({ source: 'chat', text: 'Gave that presentation even though I was scared', quote: 'gave the presentation even though I was scared' });
    expect(await listWinProposals(vault)).toHaveLength(0);
    expect(await listWins(vault)).toHaveLength(1);
  });

  it('a dismissed proposal is gone and is not proposed again', async () => {
    const vault = await createVault('correct horse battery');
    await vault.put('messages', 'm1', msg('m1', 'I said no to my boss for once.'));
    const win = { text: 'Said no to my boss', source: 'm1', quote: 'said no to my boss' };
    await extractCards(vault, creds({ cards: [], wins: [win] }), 't1');
    await dismissWin(vault, (await listWinProposals(vault))[0].id);
    await vault.put('messages', 'm2', msg('m2', 'Still proud I said no to my boss.'));
    await extractCards(vault, creds({ cards: [], wins: [{ ...win, source: 'm2' }] }), 't1');
    expect(await listWinProposals(vault)).toHaveLength(0);
  });

  it('one past win shows on a calm card, never repeating within 7 days unless there are fewer than 3', async () => {
    const vault = await createVault('correct horse battery');
    const a = await addWin(vault, 'Got through the review', D(1)), b = await addWin(vault, 'Called Mom', D(2)), c = await addWin(vault, 'Went for a run', D(3));
    expect(flashText(a!)).toBe('Remember 1 Oct: Got through the review.');
    const seen = new Set<string>();
    for (const day of [10, 11, 12]) { const w = (await pickWin(vault, D(day)))!; expect(seen.has(w.id)).toBe(false); seen.add(w.id); }
    expect(seen).toEqual(new Set([a!.id, b!.id, c!.id]));
    expect(await pickWin(vault, D(13))).toBeNull();                          // all three were shown in the last 7 days: nothing repeats
    expect((await pickWin(vault, D(17, 13)))!.id).toBe(a!.id);               // 7 days after the first one was shown, it is allowed again
  });

  it('with fewer than 3 wins they may repeat, and an empty list shows nothing', async () => {
    const vault = await createVault('correct horse battery');
    expect(await pickWin(vault, D(1))).toBeNull();
    const a = await addWin(vault, 'Called Mom', D(1));
    expect((await pickWin(vault, D(2)))!.id).toBe(a!.id);
    expect((await pickWin(vault, D(3)))!.id).toBe(a!.id);
  });

  it('the same message keeps its win when the screen is opened again, so reopening does not use up wins', async () => {
    const vault = await createVault('correct horse battery');
    await addWin(vault, 'Called Mom', D(1)); await addWin(vault, 'Went for a run', D(2)); await addWin(vault, 'Got through the review', D(3));
    const first = await flashFor(vault, 'msg-1', D(10));
    expect((await flashFor(vault, 'msg-1', D(10, 14)))!.id).toBe(first!.id);
    expect((await flashFor(vault, 'msg-2', D(11)))!.id).not.toBe(first!.id);
  });
});
