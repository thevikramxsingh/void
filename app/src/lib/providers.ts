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

/** The chat models installed in the user's own Ollama (embedding models are left out). */
export async function listOllamaModels(fetchImpl: typeof fetch = fetch): Promise<{ ok: true; models: string[] } | { ok: false; message: string }> {
  try {
    const res = await fetchImpl(`${OLLAMA_URL}/api/tags`);
    if (!res.ok) return { ok: false, message: `Ollama answered with a problem (code ${res.status}).` };
    const models = ((await res.json())?.models ?? []).map((m: any) => String(m?.name ?? '')).filter((n: string) => n && !/embed/i.test(n));
    return { ok: true, models };
  } catch {
    return { ok: false, message: "Can't reach Ollama. Open the Ollama app, and if it is open, allow Void to talk to it (the steps are on this screen)." };
  }
}
/** Which setup help to show: Ollama answered with models (nothing to do), answered with none (pull one), or did not answer (install it, allow Void). */
export function ollamaSetupState(l: Awaited<ReturnType<typeof listOllamaModels>>): 'connected' | 'no-model' | 'unreachable' {
  return !l.ok ? 'unreachable' : l.models.length ? 'connected' : 'no-model';
}
/** The user's choice if it is installed, else Void's default if installed, else the first installed model, else nothing. */
export function pickOllamaModel(models: string[], wanted = ''): string {
  return models.includes(wanted) ? wanted : models.includes(MODELS.ollama.chat) ? MODELS.ollama.chat : (models[0] ?? '');
}

export async function checkKey(provider: ProviderId, rawKey: string, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  const key = rawKey.trim();
  if (provider === 'ollama') {
    // For Ollama the saved "key" is the chosen model name (empty means the default). There is no secret.
    const l = await listOllamaModels(fetchImpl);
    if (!l.ok) return l;
    if (!l.models.length) return { ok: false, message: `Ollama is running, but no model is installed yet. In Terminal, type: ollama pull ${MODELS.ollama.chat}` };
    if (key && !l.models.includes(key)) return { ok: false, message: `The model ${key} isn't installed in Ollama. Pick one from the list.` };
    return { ok: true };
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
      { model: key || MODELS.ollama.chat, stream: false, format: 'json', options: { temperature: 0.7 },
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

// ---- Voice notes (M3, F8) ----

/** Transcription models. '' means the provider can't take audio (Claude's API and Ollama have no speech-to-text).
 *  Not checked against live docs when written (2026-11-28, the docs could not be fetched): check on the first real-key try, like the chat models. */
export const VOICE_MODELS: Record<ProviderId, { solo: string; group: string }> = {
  openai: { solo: 'gpt-4o-transcribe', group: 'gpt-4o-transcribe-diarize' },
  gemini: { solo: MODELS.gemini.chat, group: MODELS.gemini.chat },
  anthropic: { solo: '', group: '' },
  ollama: { solo: '', group: '' },
};
/** Largest file each provider takes in one request. Gemini's inline limit is 20 MB for the whole request, and base64 adds a third. */
export const VOICE_MAX_BYTES: Record<ProviderId, number> = { openai: 25 * 1024 * 1024, gemini: 14 * 1024 * 1024, anthropic: 0, ollama: 0 };

export interface RawTranscript { turns: { speaker: string; text: string }[]; unclear: string[] }

const GEMINI_VOICE_PROMPT = (group: boolean) => [
  'Transcribe this voice note word for word, in the language spoken. Do not summarise, translate or add anything.',
  group ? 'It is from a group chat: split it into speaker turns and label speakers "Speaker 1", "Speaker 2" and so on, in order of first speaking.'
    : 'Treat it as one speaker unless there are clearly several voices; then split it into turns labelled "Speaker 1", "Speaker 2".',
  'List in "unclear" every word or short phrase you were not sure you heard correctly, spelled exactly as in your transcript.',
  'Answer with only this JSON: {"turns":[{"speaker":"Speaker 1","text":"..."}],"unclear":["..."]}',
].join('\n');

/** A token below this probability counts as a word the user should check. */
export const LOW_CONFIDENCE = 0.4;

/** Words that contain any token below LOW_CONFIDENCE. A token that starts with a space starts a new word. */
export function unclearFromLogprobs(lp: { token: string; logprob: number }[]): string[] {
  const out: string[] = []; let word = '', low = false;
  const flush = () => { const w = word.trim().replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''); if (w && low && !out.includes(w)) out.push(w); word = ''; low = false; };
  for (const t of lp) {
    if (/^\s/.test(t.token)) flush();
    word += t.token;
    if (Math.exp(t.logprob) < LOW_CONFIDENCE) low = true;
  }
  flush();
  return out;
}

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** One call: audio in, text with speaker turns (best effort) and unsure words out. */
export async function transcribeAudio(provider: ProviderId, apiKey: string, audio: Blob, opts: { mime: string; uploadName: string; group: boolean }, f: typeof fetch = fetch): Promise<RawTranscript> {
  const key = apiKey.trim();
  if (!VOICE_MODELS[provider].solo) throw new ProviderError('Voice notes need an OpenAI or Google key for now.');
  if (provider === 'gemini') {
    const data = await post(provider, `https://generativelanguage.googleapis.com/v1beta/models/${VOICE_MODELS.gemini.solo}:generateContent`, { 'x-goog-api-key': key },
      { contents: [{ role: 'user', parts: [{ text: GEMINI_VOICE_PROMPT(opts.group) }, { inlineData: { mimeType: opts.mime, data: await toBase64(audio) } }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0 } }, f);
    const text = data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text ?? '').join('');
    let j: any;
    try { j = JSON.parse(String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); } catch { j = null; }
    if (!j || !Array.isArray(j.turns)) throw new ProviderError("Google sent back something Void couldn't read. Try again.");
    return {
      turns: j.turns.filter((t: any) => typeof t?.text === 'string').map((t: any) => ({ speaker: String(t.speaker ?? ''), text: t.text })),
      unclear: Array.isArray(j.unclear) ? j.unclear.filter((w: unknown): w is string => typeof w === 'string' && !!w.trim()) : [],
    };
  }
  // OpenAI takes multipart form data, so not the JSON `post` helper; the browser sets the boundary header itself.
  const form = new FormData();
  form.append('file', new File([audio], opts.uploadName, { type: opts.mime }));
  form.append('model', opts.group ? VOICE_MODELS.openai.group : VOICE_MODELS.openai.solo);
  if (opts.group) { form.append('response_format', 'diarized_json'); form.append('chunking_strategy', 'auto'); }
  else { form.append('response_format', 'json'); form.append('include[]', 'logprobs'); }
  let res: Response;
  try { res = await f('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form }); }
  catch { throw new ProviderError("Can't reach OpenAI right now. Check your internet and try again."); }
  if (!res.ok) throw new ProviderError(explain(provider, res.status));
  let data: any;
  try { data = await res.json(); } catch { throw new ProviderError("OpenAI sent something Void couldn't read. Try again."); }
  if (Array.isArray(data?.segments)) {
    // Speaker model: join one speaker's back-to-back segments into one turn.
    const turns: RawTranscript['turns'] = [];
    for (const s of data.segments) {
      const t = String(s?.text ?? '').trim(); if (!t) continue;
      const sp = String(s?.speaker ?? '');
      const last = turns[turns.length - 1];
      if (last && last.speaker === sp) last.text += ' ' + t; else turns.push({ speaker: sp, text: t });
    }
    return { turns, unclear: [] }; // the speaker model gives no word confidence
  }
  if (typeof data?.text !== 'string') throw new ProviderError("OpenAI sent something Void couldn't read. Try again.");
  return { turns: [{ speaker: '', text: data.text }], unclear: Array.isArray(data.logprobs) ? unclearFromLogprobs(data.logprobs) : [] };
}
