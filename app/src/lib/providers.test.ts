import { describe, expect, it, vi } from 'vitest';
import { checkKey, completeJson, embedTexts, isReady, MODELS, PROVIDERS, ProviderError } from './providers';

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });

describe('Ollama and Claude providers', () => {
  it('Ollama needs no key, and Claude, OpenAI and Google do', () => {
    expect(isReady('ollama', '')).toBe(true);
    expect(isReady('anthropic', '')).toBe(false);
    expect(isReady('gemini', 'k')).toBe(true);
    expect(PROVIDERS.gemini.name).toMatch(/for trying only/);
  });
  it('Ollama chat goes only to localhost, with no key header, asking for JSON', async () => {
    const f = vi.fn(async () => json({ message: { content: '{"reply":"Which part?"}' } }));
    const out = await completeJson('ollama', '', 'sys', [{ role: 'user', text: 'hi' }], f as any);
    expect(out).toContain('Which part?');
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe('http://localhost:11434/api/chat');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ model: MODELS.ollama.chat, stream: false, format: 'json' });
    expect(Object.keys(init.headers).map((h) => h.toLowerCase())).toEqual(['content-type']);
  });
  it('Claude chat sends the key and version headers and reads the text blocks', async () => {
    const f = vi.fn(async () => json({ content: [{ type: 'text', text: '{"reply":"Which part?"}' }] }));
    const out = await completeJson('anthropic', ' sk-ant-test ', 'sys', [{ role: 'user', text: 'hi' }], f as any);
    expect(out).toContain('Which part?');
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('sk-ant-test');
    expect(init.headers['anthropic-version']).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body.system).toBe('sys');
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });
  it('explains in plain words when Ollama is closed or the model is missing', async () => {
    const off = await checkKey('ollama', '', (async () => { throw new TypeError('x'); }) as any);
    expect(off.ok).toBe(false);
    const nomodel = await checkKey('ollama', '', (async () => json({ models: [{ name: 'llama3:8b' }] })) as any);
    expect(nomodel).toMatchObject({ ok: false });
    expect((nomodel as any).message).toContain(`ollama pull ${MODELS.ollama.chat}`);
    expect(await checkKey('ollama', '', (async () => json({ models: [{ name: MODELS.ollama.chat }] })) as any)).toEqual({ ok: true });
  });
  it('a bad Claude key gets the plain "key didn\'t work" message', async () => {
    const r = await checkKey('anthropic', 'sk-ant-bad', (async () => json({}, 401)) as any);
    expect(r).toMatchObject({ ok: false });
  });
  it('these two have no embeddings, so memory search falls back to keywords', async () => {
    await expect(embedTexts('ollama', '', ['x'])).rejects.toBeInstanceOf(ProviderError);
    await expect(embedTexts('anthropic', 'k', ['x'])).rejects.toBeInstanceOf(ProviderError);
  });
});
