import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { checkAudio, confirmVoice, highlight, transcribe, MAX_SECONDS } from './voice';
import type { Message } from './types';
import { HEAVY_LINE } from './heavy';

beforeEach(async () => { await wipeDatabase(); });

// Made-up audio bytes: the provider is faked, so the content never matters.
const opus = () => new File([new Uint8Array([79, 103, 103, 83, 1, 2, 3, 4])], 'PTT-20261128-WA0003.opus', { type: '' });

function geminiFake(answer: unknown, seen: { body?: any; url?: string }[] = []) {
  return (async (url: string, init?: RequestInit) => {
    seen.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
}

describe('voice notes (F8)', () => {
  it('a WhatsApp .opus voice note becomes a draft transcript, and nothing is saved before the user confirms', async () => {
    const vault = await createVault('correct horse battery');
    const file = opus();
    const ok = checkAudio(file, 'gemini', null);
    expect(ok).toMatchObject({ ok: true, mime: 'audio/ogg' });
    if (!ok.ok) return;

    const seen: { body?: any; url?: string }[] = [];
    const creds = { provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: geminiFake({ turns: [{ speaker: 'A', text: 'The meeting ran late and I skipped lunch again.' }], unclear: ['skipped'] }, seen) };
    const draft = await transcribe(creds, file, { mime: ok.mime, uploadName: ok.uploadName, group: false, source: 'file' });

    expect(seen).toHaveLength(1); // one call per voice note
    const part = seen[0].body.contents[0].parts.find((p: any) => p.inlineData);
    expect(part.inlineData.mimeType).toBe('audio/ogg');
    expect(draft.turns).toEqual([{ speaker: 'A', text: 'The meeting ran late and I skipped lunch again.', own: true }]);
    expect(draft.unclear).toEqual(['skipped']);

    // The draft exists only on screen: nothing is in the vault yet, so nothing can become a card.
    expect(await vault.list('messages')).toEqual([]);
    expect(await vault.list('voiceNotes')).toEqual([]);

    const edited = { ...draft, turns: [{ ...draft.turns[0], text: 'The meeting ran late and I skipped lunch again today.' }] };
    const { mine: msg, reply } = await confirmVoice(vault, edited, { topic: 't1', keepOthers: false, now: new Date('2026-11-28T10:00:00') });
    const saved = await vault.list<Message>('messages');
    expect(saved).toHaveLength(1);
    expect(reply).toBeNull(); // an ordinary note gets no reply (C19)
    expect(saved[0]).toMatchObject({ id: msg.id, role: 'user', source: 'file', topic: 't1', text: 'The meeting ran late and I skipped lunch again today.', voiceNote: expect.any(String) });
  });

  it('a voice note with heavy words gets the offline heavy-moment check: no question, the step-back line, and the heavy flag', async () => {
    const vault = await createVault('correct horse battery');
    // confirmVoice takes no AI key at all, so the check is the on-device word list and works offline.
    const draft = { source: 'voice' as const, group: false, unclear: [], turns: [{ speaker: '', text: "Honestly I don't want to be here anymore.", own: true }] };
    const { mine, reply } = await confirmVoice(vault, draft, { topic: 't1', keepOthers: false, now: new Date('2026-11-28T10:00:00') });
    expect(mine.flags?.heavy).toBe(true);
    expect(reply).toMatchObject({ role: 'void', topic: 't1', text: HEAVY_LINE, flags: { heavy: true } });
    expect(reply!.text).not.toContain('?');
    const saved = (await vault.list<Message>('messages')).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (a.role === 'user' ? -1 : 1));
    expect(saved.map((m) => m.role)).toEqual(['user', 'void']);

    // Only the user's own words are checked: someone else in a group note saying it does not make it the user's heavy moment.
    const group = { source: 'file' as const, group: true, unclear: [], turns: [
      { speaker: 'Speaker 1', text: 'That film where he wants to die at the end was so slow.', own: false },
      { speaker: 'Speaker 2', text: 'I fell asleep halfway through.', own: true },
    ] };
    const plain = await confirmVoice(vault, group, { topic: 't2', keepOthers: true });
    expect(plain.reply).toBeNull();
    expect(plain.mine.flags?.heavy).toBeFalsy();
  });

  it('a group-chat note keeps only the parts the user ticked as their own, and others only if they choose', async () => {
    const vault = await createVault('correct horse battery');
    const creds = { provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: geminiFake({ turns: [
      { speaker: 'Speaker 1', text: 'Are you coming on Sunday?' },
      { speaker: 'Speaker 2', text: 'I am not sure, I feel worn out.' },
    ], unclear: [] }) };
    const draft = await transcribe(creds, opus(), { mime: 'audio/ogg', uploadName: 'note.ogg', group: true, source: 'file' });
    expect(draft.turns.map((t) => t.own)).toEqual([false, false]); // nothing is assumed to be the user's words

    const ticked = { ...draft, turns: draft.turns.map((t, i) => ({ ...t, own: i === 1 })) };
    await confirmVoice(vault, ticked, { topic: 't1', keepOthers: false });
    const [m] = await vault.list<Message>('messages');
    expect(m.text).toBe('I am not sure, I feel worn out.');
    const [note] = await vault.list<{ turns: { text: string; own: boolean }[] }>('voiceNotes');
    expect(note.turns).toEqual([{ speaker: 'Speaker 2', text: 'I am not sure, I feel worn out.', own: true }]);

    await wipeDatabase();
    const v2 = await createVault('correct horse battery');
    await confirmVoice(v2, ticked, { topic: 't1', keepOthers: true });
    const [n2] = await v2.list<{ turns: { own: boolean }[] }>('voiceNotes');
    expect(n2.turns.map((t) => t.own)).toEqual([false, true]);
    const [m2] = await v2.list<Message>('messages');
    expect(m2.text).toBe('I am not sure, I feel worn out.'); // others' words never go into the message used for cards
  });

  it('OpenAI: sends .opus as .ogg, marks low-confidence words, and uses the speaker model for group chats', async () => {
    const seen: { url: string; form: FormData }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      seen.push({ url, form: init?.body as FormData });
      const group = (init?.body as FormData).get('model') === 'gpt-4o-transcribe-diarize';
      const json = group
        ? { text: 'hi there. fine thanks.', segments: [{ speaker: 'A', text: 'hi there.' }, { speaker: 'B', text: 'fine thanks.' }] }
        : { text: 'I barely slept', logprobs: [{ token: 'I', logprob: -0.01 }, { token: ' bare', logprob: -2.3 }, { token: 'ly', logprob: -0.1 }, { token: ' slept', logprob: -0.05 }] };
      return new Response(JSON.stringify(json), { status: 200 });
    }) as unknown as typeof fetch;
    const creds = { provider: 'openai' as const, apiKey: 'sk-test', fetchImpl: f };
    const ok = checkAudio(opus(), 'openai', 60);
    if (!ok.ok) throw new Error('should accept');
    expect(ok.uploadName).toMatch(/\.ogg$/);

    const d = await transcribe(creds, opus(), { mime: ok.mime, uploadName: ok.uploadName, group: false, source: 'file' });
    expect(seen[0].url).toBe('https://api.openai.com/v1/audio/transcriptions');
    expect((seen[0].form.get('file') as File).name).toMatch(/\.ogg$/);
    expect(seen[0].form.get('model')).toBe('gpt-4o-transcribe');
    expect(d.turns).toEqual([{ speaker: '', text: 'I barely slept', own: true }]);
    expect(d.unclear).toEqual(['barely']);

    const g = await transcribe(creds, opus(), { mime: ok.mime, uploadName: ok.uploadName, group: true, source: 'file' });
    expect(seen[1].form.get('model')).toBe('gpt-4o-transcribe-diarize');
    expect(g.turns.map((t) => t.speaker)).toEqual(['A', 'B']);
  });

  it('turns away audio it cannot take, in plain words', () => {
    expect(checkAudio(new File(['x'], 'a.mp3'), 'gemini', MAX_SECONDS + 1)).toMatchObject({ ok: false, message: expect.stringMatching(/20 minutes/) });
    expect(checkAudio(new File(['x'], 'a.txt', { type: 'text/plain' }), 'gemini', 10)).toMatchObject({ ok: false });
    expect(checkAudio(new File(['x'], 'a.m4a'), 'ollama', 10)).toMatchObject({ ok: false, message: expect.stringMatching(/OpenAI or Google/) });
    expect(checkAudio({ name: 'big.wav', type: 'audio/wav', size: 30 * 1024 * 1024 }, 'openai', null)).toMatchObject({ ok: false, message: expect.stringMatching(/too big/) });
    for (const n of ['a.mp3', 'a.m4a', 'a.ogg', 'a.opus', 'a.wav']) expect(checkAudio(new File(['x'], n), 'openai', 10).ok).toBe(true);
  });

  it('says so when nothing could be heard', async () => {
    const creds = { provider: 'gemini' as const, apiKey: 'AIza-test', fetchImpl: geminiFake({ turns: [], unclear: [] }) };
    await expect(transcribe(creds, opus(), { mime: 'audio/ogg', uploadName: 'n.ogg', group: false, source: 'file' })).rejects.toThrow(/couldn't hear any words/);
  });

  it('highlights low-confidence words', () => {
    expect(highlight('I barely slept, barely.', ['barely'])).toEqual([
      { text: 'I ', unclear: false }, { text: 'barely', unclear: true }, { text: ' slept, ', unclear: false }, { text: 'barely', unclear: true }, { text: '.', unclear: false },
    ]);
    expect(highlight('plain', [])).toEqual([{ text: 'plain', unclear: false }]);
  });
});
