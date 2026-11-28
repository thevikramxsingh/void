// One small interface so more providers can be added later: key check, chat (JSON out) and embeddings.
export type ProviderId = 'ollama' | 'anthropic' | 'openai' | 'gemini';

export interface ProviderInfo { id: ProviderId; name: string; keyUrl: string; blurb: string; hint: string; needsKey: boolean }

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  ollama: {
    id: 'ollama', name: 'Ollama on this computer', needsKey: false,
    keyUrl: 'https://ollama.com/download',
    blurb: 'Free. Runs on this computer and sends nothing anywhere. One-time download of about 3 GB. Replies are plainer than the paid options.',
    hint: 'No key needed',
  },
  anthropic: {
    id: 'anthropic', name: 'Claude (Anthropic)', needsKey: true,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    blurb: 'Paid, a few rupees a day. Your text is not used for training without your permission.',
    hint: 'Starts with sk-ant-',
  },
  openai: {
    id: 'openai', name: 'OpenAI', needsKey: true,
    keyUrl: 'https://platform.openai.com/api-keys',
    blurb: 'Paid. Not used for training by default. Kept up to 30 days for abuse checks.',
    hint: 'Starts with sk-',
  },
  gemini: {
    id: 'gemini', name: 'Google Gemini (free, for trying only)', needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    blurb: 'Free but limited to about 20 replies a day, and Google may use and read what you write.',
    hint: 'Starts with AIza',
  },
};

/** True when Void has what it needs to talk: a key, or Ollama (which has none). */
export const isReady = (provider: ProviderId, apiKey: string): boolean => !PROVIDERS[provider].needsKey || !!apiKey;

export const OLLAMA_URL = 'http://localhost:11434';
const ANTHROPIC_HEADERS = (key: string) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });

export type KeyCheck = { ok: true } | { ok: false; message: string };

export function maskKey(key: string): string {
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}…${key.slice(-3)}`;
}

export async function checkKey(provider: ProviderId, rawKey: string, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  const key = rawKey.trim();
  if (provider === 'ollama') {
    try {
      const res = await fetchImpl(`${OLLAMA_URL}/api/tags`);
      if (!res.ok) return { ok: false, message: `Ollama answered with a problem (code ${res.status}).` };
      const have = ((await res.json())?.models ?? []).map((m: any) => String(m?.name ?? ''));
      if (!have.some((n: string) => n === MODELS.ollama.chat || n.startsWith(MODELS.ollama.chat.split(':')[0] + ':' + MODELS.ollama.chat.split(':')[1]))) {
        return { ok: false, message: `Ollama is running, but the model isn't downloaded yet. In Terminal, type: ollama pull ${MODELS.ollama.chat}` };
      }
      return { ok: true };
    } catch {
      return { ok: false, message: "Can't reach Ollama. Open the Ollama app, and if it is open, allow Void to talk to it (the steps are on this screen)." };
    }
  }
  if (!key) return { ok: false, message: 'Paste your key in the box first.' };
  if (/\s/.test(key)) return { ok: false, message: "This key has a space in it. Check you copied just the key." };
  try {
    const res = provider === 'gemini'
      ? await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } })
      : provider === 'anthropic'
        ? await fetchImpl('https://api.anthropic.com/v1/models?limit=1', { headers: ANTHROPIC_HEADERS(key) })
        : await fetchImpl('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    if (res.ok) return { ok: true };
    const name = PROVIDERS[provider].name;
    if (res.status === 429) return { ok: false, message: `This key has run out of credit, or is being used too fast. Wait a minute, or check your ${name} account.` };
    if (res.status === 400 || res.status === 401 || res.status === 403) return { ok: false, message: "This key didn't work. Check you copied all of it." };
    return { ok: false, message: `${name} had a problem (code ${res.status}). Try again in a moment.` };
  } catch {
    return { ok: false, message: `Can't reach ${PROVIDERS[provider].name} right now. Check your internet and try again.` };
  }
}

// ---- Chat and embeddings (M2) ----

/** Model names live here only. Check them against each provider's current docs when a real key is first tried. */
export const MODELS: Record<ProviderId, { chat: string; embed: string }> = {
  gemini: { chat: 'gemini-3.5-flash', embed: 'gemini-embedding-001' },
  openai: { chat: 'gpt-4o-mini', embed: 'text-embedding-3-small' },
  // Claude has no embedding model of its own, so memory search uses keywords. Haiku is the small, cheap tier.
  anthropic: { chat: 'claude-haiku-5-5', embed: '' },
  // gemma3:4b is a 3.3 GB download (ollama.com/library/gemma3:4b) and fits an 8 GB Mac. Local search is keywords only.
  ollama: { chat: 'gemma3:4b', embed: '' },
};

export interface Turn { role: 'user' | 'assistant'; text: string }

/** A plain-words error that is safe to show the user. */
export class ProviderError extends Error {}

function explain(provider: ProviderId, status: number): string {
  const name = PROVIDERS[provider].name;
  if (status === 429) return `This key has run out of credit, or is being used too fast. Wait a minute, or check your ${name} account.`;
  if (status === 400 || status === 401 || status === 403) return "This key didn't work. Check it in Settings.";
  return `${name} had a problem (code ${status}). Try again in a moment.`;
}

async function post(provider: ProviderId, url: string, headers: Record<string, string>, body: unknown, f: typeof fetch): Promise<any> {
  let res: Response;
  try {
    res = await f(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  } catch {
    throw new ProviderError(provider === 'ollama' ? "Can't reach Ollama. Open the Ollama app and try again." : `Can't reach ${PROVIDERS[provider].name} right now. Check your internet and try again.`);
  }
  if (!res.ok) throw new ProviderError(explain(provider, res.status));
  try { return await res.json(); } catch { throw new ProviderError(`${PROVIDERS[provider].name} sent something Void couldn't read. Try again.`); }
}

/** Asks the model for a JSON answer. Returns the raw JSON text. */
export async function completeJson(provider: ProviderId, apiKey: string, system: string, turns: Turn[], f: typeof fetch = fetch): Promise<string> {
  const key = apiKey.trim();
  if (provider === 'ollama') {
    const data = await post(provider, `${OLLAMA_URL}/api/chat`, {},
      { model: MODELS.ollama.chat, stream: false, format: 'json', options: { temperature: 0.7 },
        messages: [{ role: 'system', content: system }, ...turns.map((t) => ({ role: t.role, content: t.text }))] }, f);
    const text = data?.message?.content;
    if (!text) throw new ProviderError('Ollama sent an empty answer. Try again.');
    return text;
  }
  if (provider === 'anthropic') {
    const data = await post(provider, 'https://api.anthropic.com/v1/messages', ANTHROPIC_HEADERS(key),
      { model: MODELS.anthropic.chat, max_tokens: 1024, temperature: 0.7, system,
        messages: turns.map((t) => ({ role: t.role, content: t.text })) }, f);
    const text = data?.content?.filter((b: any) => b?.type === 'text').map((b: any) => b.text).join('');
    if (!text) throw new ProviderError('Claude sent an empty answer. Try again.');
    return text;
  }
  if (provider === 'gemini') {
    const data = await post(provider, `https://generativelanguage.googleapis.com/v1beta/models/${MODELS.gemini.chat}:generateContent`,
      { 'x-goog-api-key': key },
      { systemInstruction: { parts: [{ text: system }] },
        contents: turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] })),
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 } }, f);
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? '').join('');
    if (!text) throw new ProviderError('Google sent an empty answer. Try again.');
    return text;
  }
  const data = await post(provider, 'https://api.openai.com/v1/chat/completions', { Authorization: `Bearer ${key}` },
    { model: MODELS.openai.chat, response_format: { type: 'json_object' }, temperature: 0.7,
      messages: [{ role: 'system', content: system }, ...turns.map((t) => ({ role: t.role, content: t.text }))] }, f);
  const text = data?.choices?.[0]?.message?.content;
  if (!text) throw new ProviderError('OpenAI sent an empty answer. Try again.');
  return text;
}

/** One vector per text. Used by memory search. */
export async function embedTexts(provider: ProviderId, apiKey: string, texts: string[], f: typeof fetch = fetch): Promise<number[][]> {
  const key = apiKey.trim();
  if (provider === 'ollama' || provider === 'anthropic') throw new ProviderError('This provider has no search model. Void uses keyword search instead.');
  if (provider === 'gemini') {
    const model = MODELS.gemini.embed;
    const data = await post(provider, `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents`, { 'x-goog-api-key': key },
      { requests: texts.map((t) => ({ model: `models/${model}`, content: { parts: [{ text: t }] } })) }, f);
    const out = data?.embeddings?.map((e: any) => e?.values);
    if (!Array.isArray(out) || out.length !== texts.length) throw new ProviderError('Google sent back something Void couldn\'t read.');
    return out;
  }
  const data = await post(provider, 'https://api.openai.com/v1/embeddings', { Authorization: `Bearer ${key}` },
    { model: MODELS.openai.embed, input: texts }, f);
  const out = data?.data?.map((e: any) => e?.embedding);
  if (!Array.isArray(out) || out.length !== texts.length) throw new ProviderError('OpenAI sent back something Void couldn\'t read.');
  return out;
}
