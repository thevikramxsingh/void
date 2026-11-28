// One small interface so more providers can be added later. M1 only needs the key check.
export type ProviderId = 'gemini' | 'openai';

export interface ProviderInfo { id: ProviderId; name: string; keyUrl: string; blurb: string; hint: string }

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  gemini: {
    id: 'gemini', name: 'Google Gemini',
    keyUrl: 'https://aistudio.google.com/apikey',
    blurb: 'Free to start. Needs a Google account. About a minute.',
    hint: 'Starts with AIza',
  },
  openai: {
    id: 'openai', name: 'OpenAI',
    keyUrl: 'https://platform.openai.com/api-keys',
    blurb: 'Paid. Needs a card on your OpenAI account.',
    hint: 'Starts with sk-',
  },
};

export type KeyCheck = { ok: true } | { ok: false; message: string };

export function maskKey(key: string): string {
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}…${key.slice(-3)}`;
}

export async function checkKey(provider: ProviderId, rawKey: string, fetchImpl: typeof fetch = fetch): Promise<KeyCheck> {
  const key = rawKey.trim();
  if (!key) return { ok: false, message: 'Paste your key in the box first.' };
  if (/\s/.test(key)) return { ok: false, message: "This key has a space in it. Check you copied just the key." };
  try {
    const res = provider === 'gemini'
      ? await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } })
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
