// Conversation memory: find what the user said before. Embeddings when the AI works, plain keywords when it doesn't.
import type { Vault } from './store';
import type { Message } from './types';
import { embedTexts } from './providers';
import type { Creds } from './jobs';

export interface Hit { id: string; day: string; text: string; score: number }
interface Vec { id: string; vec: number[] }

export const dayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** "last month", "yesterday" and so on, as an inclusive range of local dates. */
export function parseWindow(query: string, now = new Date()): { from: string; to: string } | null {
  const q = query.toLowerCase();
  const day = (offset: number) => { const d = new Date(now); d.setDate(d.getDate() + offset); return dayOf(d); };
  if (/\blast month\b/.test(q)) return { from: dayOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: dayOf(new Date(now.getFullYear(), now.getMonth(), 0)) };
  if (/\bthis month\b/.test(q)) return { from: dayOf(new Date(now.getFullYear(), now.getMonth(), 1)), to: dayOf(now) };
  if (/\blast week\b/.test(q)) return { from: day(-7), to: dayOf(now) };
  if (/\byesterday\b/.test(q)) return { from: day(-1), to: day(-1) };
  if (/\btoday\b/.test(q)) return { from: dayOf(now), to: dayOf(now) };
  return null;
}

const STOP = new Set('the and for you your what did was were that this with about have has not but are from they them then than there their when how why who which would could should said say told tell last month week today yesterday i me my mine we our it its is be been am an of in on at to a'.split(' '));
export const tokens = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !STOP.has(w));

export function keywordScore(query: string, text: string): number {
  const q = [...new Set(tokens(query))];
  if (!q.length) return 0;
  const t = new Set(tokens(text));
  return q.filter((w) => t.has(w) || [...t].some((x) => x.startsWith(w.slice(0, 5)) && w.length >= 5)).length / q.length;
}

/** Best effort: if the AI call fails the message is simply found by keywords instead. */
export async function indexMessage(vault: Vault, creds: Creds, msg: Message): Promise<boolean> {
  try {
    const [vec] = await embedTexts(creds.provider, creds.apiKey, [msg.text.slice(0, 2000)], creds.fetchImpl ?? fetch);
    await vault.put<Vec>('vectors', msg.id, { id: msg.id, vec });
    return true;
  } catch { return false; }
}

/** Cosine at or above this counts as related. Measured with the real gemini-embedding-001 (npm run eval:real, 2026-11-28):
 *  related pairs 0.64 to 0.75, unrelated pairs 0.51 to 0.60, so the gap sits near 0.62. Small sample (15 pairs): re-run the eval if the embedding model changes. */
export const MIN_COSINE = 0.62;
export const MIN_KEYWORD = 0.34;

export async function searchMemory(vault: Vault, creds: Creds | null, query: string,
  opts: { k?: number; exclude?: Set<string>; now?: Date } = {}): Promise<Hit[]> {
  const { k = 5, exclude = new Set<string>(), now = new Date() } = opts;
  const win = parseWindow(query, now);
  const all = (await vault.list<Message>('messages')).filter((m) => m.role === 'user' && !exclude.has(m.id) && (!win || (m.day >= win.from && m.day <= win.to)));
  if (!all.length) return [];
  let qvec: number[] | null = null; const vecs = new Map<string, number[]>();
  if (creds) {
    try {
      [qvec] = await embedTexts(creds.provider, creds.apiKey, [query.slice(0, 1000)], creds.fetchImpl ?? fetch);
      for (const v of await vault.list<Vec>('vectors')) vecs.set(v.id, v.vec);
    } catch { qvec = null; }
  }
  const hits: Hit[] = [];
  for (const m of all) {
    const v = vecs.get(m.id);
    if (qvec && v) { const s = cosine(qvec, v); if (s >= MIN_COSINE) hits.push({ id: m.id, day: m.day, text: m.text, score: s }); }
    else { const s = keywordScore(query, m.text); if (s >= MIN_KEYWORD) hits.push({ id: m.id, day: m.day, text: m.text, score: s }); }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, k);
}
