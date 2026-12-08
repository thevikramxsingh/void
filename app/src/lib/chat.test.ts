import { describe, expect, it, vi } from 'vitest';
import { buildSystem, noQuestions, oneQuestion, respond } from './chat';
import { HEAVY_LINE } from './heavy';
import { JobFailed } from './jobs';
import type { Message } from './types';

const opts = { justListen: false, detect: true, memory: [], today: '2026-11-28', therapy: 'not-now' as const };
const geminiAnswer = (obj: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] } }] }), { status: 200 });
const creds = (f: typeof fetch) => ({ provider: 'gemini' as const, apiKey: 'test-key', fetchImpl: f });
const good = { reply: 'Which part of that meeting is still with you?', flags: { overthinking: false, low_mood: false, heavy: false, moment: false } };

describe('chat reply', () => {
  it('returns one question and sends only the user text, the key header and no third party', async () => {
    const f = vi.fn(async () => geminiAnswer(good));
    const r = await respond(creds(f as any), [], 'My review went badly today', opts);
    expect(r.text).toBe(good.reply); expect(r.heavy).toBe(false); expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('generativelanguage.googleapis.com');
    expect((init.headers as any)['x-goog-api-key']).toBe('test-key');
    expect(String(url)).not.toContain('test-key');
  });
  it('cuts everything after the first question', () => {
    expect(oneQuestion('That sounds hard. What happened next? And how did you feel?')).toBe('That sounds hard. What happened next?');
  });
  it('just listen removes questions', () => {
    expect(noQuestions('That sounds hard. What happened next?')).toBe('That sounds hard.');
    expect(noQuestions('What happened next?')).toBe("I'm listening.");
  });
  it('a local heavy hit makes no AI call and no question', async () => {
    const f = vi.fn();
    const r = await respond(creds(f as any), [], 'I want to kill myself', opts);
    expect(f).not.toHaveBeenCalled(); expect(r.heavy).toBe(true); expect(r.text).toBe(HEAVY_LINE); expect(r.text).not.toContain('?');
  });
  it('the AI flag also throws away the drilling reply', async () => {
    const f = vi.fn(async () => geminiAnswer({ reply: 'Tell me more about why?', flags: { heavy: true } }));
    const r = await respond(creds(f as any), [], 'Nothing feels worth it lately', opts);
    expect(r.heavy).toBe(true); expect(r.text).toBe(HEAVY_LINE);
  });
  it('retries once on invalid output, then fails in plain words', async () => {
    const f = vi.fn(async () => geminiAnswer('not json at all'));
    await expect(respond(creds(f as any), [], 'hello', opts)).rejects.toBeInstanceOf(JobFailed);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('rejects a reply that names a disorder, then accepts the retry', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(geminiAnswer({ reply: 'That sounds like depression. When did it start?', flags: {} }))
      .mockResolvedValueOnce(geminiAnswer(good));
    const r = await respond(creds(f as any), [], 'I feel flat', opts);
    expect(r.text).toBe(good.reply); expect(f).toHaveBeenCalledTimes(2);
  });
  it('passes recent history, starting on a user turn, and past material in the prompt', async () => {
    const hist: Message[] = [
      { id: '1', day: '2026-11-28', topic: 't', createdAt: '', role: 'void', text: 'Hi', source: 'typed' },
      { id: '2', day: '2026-11-28', topic: 't', createdAt: '', role: 'user', text: 'first thing', source: 'typed' },
    ];
    const f = vi.fn(async () => geminiAnswer(good));
    await respond(creds(f as any), hist, 'second thing', { ...opts, memory: [{ id: 'x', day: '2026-11-01', text: 'I slept badly', score: 1 }] });
    const body = JSON.parse(((f.mock.calls[0] as unknown) as [string, RequestInit])[1].body as string);
    expect(body.contents[0].role).toBe('user'); expect(body.contents).toHaveLength(2);
    expect(body.systemInstruction.parts[0].text).toContain('2026-11-01: I slept badly');
  });
  it('the prompt carries the rules', () => {
    const s = buildSystem(opts);
    for (const w of ['ONE short', 'Never diagnose', 'Hinglish', 'heavy']) expect(s).toContain(w);
  });
});

describe('detection (F16)', () => {
  const STORY = 'What if they think I am useless. What if it is over.';
  const spiral = { reply: 'Which of those thoughts is loudest right now?', flags: { overthinking: true, low_mood: true, heavy: false, moment: false } };
  it("the story's 2 am example is flagged for overthinking and low mood, and the flags are quiet notes with no label in the reply", async () => {
    const f = vi.fn(async () => geminiAnswer(spiral));
    const r = await respond(creds(f as any), [], STORY, opts);
    expect(r.flags).toMatchObject({ overthinking: true, lowMood: true, heavy: false });
    expect(r.text).not.toMatch(/overthink|low mood|depress/i);
    const system = JSON.parse(String((f.mock.calls[0] as any)[1].body)).systemInstruction.parts[0].text as string;
    expect(system).toContain('"overthinking": boolean');                // the job is asked for the flag
    expect(system).toMatch(/what if/i);                                 // and told what a spiral looks like
  });
  it('with detection off the job is not asked for these flags, and any it returns anyway are ignored', async () => {
    const f = vi.fn(async () => geminiAnswer(spiral));
    const r = await respond(creds(f as any), [], STORY, { ...opts, detect: false });
    expect(r.flags).toMatchObject({ overthinking: false, lowMood: false });
    // Only the instructions are checked: the user's own words (which here contain "what if") are of course sent.
    const system = JSON.parse(String((f.mock.calls[0] as any)[1].body)).systemInstruction.parts[0].text as string;
    expect(system).not.toMatch(/overthinking|low_mood|what if/i);
    expect(system).toContain('"heavy": boolean');                       // the safety flag stays on
  });
  it('turning detection off never turns off the heavy-moment guard', async () => {
    const f = vi.fn();
    const r = await respond(creds(f as any), [], 'I want to kill myself', { ...opts, detect: false });
    expect(r.heavy).toBe(true); expect(f).not.toHaveBeenCalled();
    const g = vi.fn(async () => geminiAnswer({ reply: 'Why?', flags: { heavy: true } }));
    expect((await respond(creds(g as any), [], 'Nothing feels worth it lately', { ...opts, detect: false })).heavy).toBe(true);
  });
});

