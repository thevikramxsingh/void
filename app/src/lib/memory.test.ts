import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { cosine, dayOf, indexMessage, keywordScore, parseWindow, searchMemory } from './memory';
import type { Message } from './types';

beforeEach(async () => { await wipeDatabase(); });
const msg = (id: string, day: string, text: string): Message => ({ id, day, topic: 't', createdAt: day, role: 'user', text, source: 'typed' });

describe('memory', () => {
  it('cosine and keyword scores', () => {
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1); expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
    expect(keywordScore('what did I say about sleep', 'I have been sleeping badly, no sleep at all')).toBeGreaterThan(0.34);
  });
  it('reads "last month" as the previous calendar month', () => {
    expect(parseWindow('what did I say about sleep last month?', new Date(2026, 11, 5))).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(parseWindow('anything', new Date())).toBeNull();
    expect(dayOf(new Date(2026, 0, 9))).toBe('2026-01-09');
  });
  it('answers "what did I say about sleep last month" from history, with no AI at all', async () => {
    const v = await createVault('correct horse battery');
    await v.put('messages', 'a', msg('a', '2026-11-10', 'I have not been sleeping, awake until 2 am before every review'));
    await v.put('messages', 'b', msg('b', '2026-11-12', 'Lunch with Tanvi was nice'));
    await v.put('messages', 'c', msg('c', '2026-12-02', 'Sleep was fine this week'));
    const hits = await searchMemory(v, null, 'what did I say about sleep last month?', { now: new Date(2026, 11, 5) });
    expect(hits.map((h) => h.id)).toEqual(['a']);
  });
  it('uses embeddings when the AI works, and falls back to keywords when it fails', async () => {
    const v = await createVault('correct horse battery');
    await v.put('messages', 'a', msg('a', '2026-11-10', 'my manager froze me out'));
    await v.put('messages', 'b', msg('b', '2026-11-11', 'baking bread on sunday'));
    const vec: Record<string, number[]> = { 'my manager froze me out': [1, 0], 'baking bread on sunday': [0, 1], 'boss trouble': [0.9, 0.1] };
    const ok = vi.fn(async (_u: any, init: any) => {
      const reqs = JSON.parse(init.body).requests as any[];
      return new Response(JSON.stringify({ embeddings: reqs.map((r) => ({ values: vec[r.content.parts[0].text] })) }), { status: 200 });
    });
    const creds = { provider: 'gemini' as const, apiKey: 'k', fetchImpl: ok as any };
    expect(await indexMessage(v, creds, msg('a', '', 'my manager froze me out'))).toBe(true);
    expect(await indexMessage(v, creds, msg('b', '', 'baking bread on sunday'))).toBe(true);
    expect((await searchMemory(v, creds, 'boss trouble')).map((h) => h.id)).toEqual(['a']);
    const down = { ...creds, fetchImpl: (async () => { throw new Error('offline'); }) as any };
    expect((await searchMemory(v, down, 'manager')).map((h) => h.id)).toEqual(['a']);
  });
});
