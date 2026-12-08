// Formative moments (F14): what happened, how it felt, what I wish had happened, who (if anyone) I blame, and a feeling image.
// A moment lives in an episode. One AI call drafts it from the user's own messages (code checks the quotes); the user can also
// write one by hand. Links to everywhere it came up (messages, cards, other moments) are found for free from shared words,
// and the user can remove or add links.
import type { Vault } from './store';
import type { Message } from './types';
import { findQuote, hasDiagnosis, runJson, type Creds } from './jobs';
import { tokens } from './memory';
import type { Card } from './cards';

/** Cool, quiet colours for the feeling image (no loud or classic calm-app palette). */
export const PALETTE = ['#8794a3', '#7a8fa6', '#6f8b94', '#8d97b0', '#9aa3ad', '#6b7785'];

export interface Mention { kind: 'message' | 'card' | 'moment'; id: string }
export interface Moment {
  id: string; episodeId: string; title: string;
  what: string; felt: string; wish: string; blame: string;   // blame: who, if anyone; empty if nobody
  emoji: string; color: string; photo?: string;              // photo: a data URL the user added, stays in the encrypted vault
  sources: { messageId: string; quote: string }[];           // the user's words a draft came from (empty for a moment written by hand)
  mentions: Mention[];
  dropped: string[];                                         // "kind:id" links the user removed, never added back by code
  byVoid: boolean; createdAt: string; updatedAt: string;
}
export type MomentFields = Pick<Moment, 'title' | 'what' | 'felt' | 'wish' | 'blame' | 'emoji' | 'color'> & { photo?: string };

export const momentEvents = new EventTarget();
const changed = () => momentEvents.dispatchEvent(new Event('change'));
const rid = () => `mo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export class WontDraft extends Error { constructor() { super('Void will not draft a moment from this message.'); } }

export async function listMoments(vault: Vault, episodeId?: string): Promise<Moment[]> {
  const all = (await vault.list<Moment>('moments')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return episodeId ? all.filter((m) => m.episodeId === episodeId) : all;
}

const momentText = (m: Pick<Moment, 'title' | 'what' | 'felt' | 'wish'>) => [m.title, m.what, m.felt, m.wish].join('\n');
const stems = (s: string) => new Set(tokens(s).map((w) => (w.length >= 5 ? w.slice(0, 5) : w)));
/** Words in common, by stem ("disappointing" and "disappointed" match). Two or more is a link: one shared word is too often chance. */
const shared = (a: string, b: string) => { const t = stems(b); return [...stems(a)].filter((w) => t.has(w)).length; };
const MIN_SHARED = 2;

/** The free memory-index step: where else was this moment mentioned. Skips links the user removed. */
export async function findMentions(vault: Vault, m: Moment): Promise<Mention[]> {
  const text = momentText(m);
  const out: Mention[] = m.mentions.filter((x) => !m.dropped.includes(`${x.kind}:${x.id}`));
  const add = (kind: Mention['kind'], id: string) => { if (!m.dropped.includes(`${kind}:${id}`) && !out.some((x) => x.kind === kind && x.id === id)) out.push({ kind, id }); };
  for (const s of m.sources) add('message', s.messageId);
  const cards = await vault.list<Card>('cards');
  for (const c of cards) if (c.sources.some((s) => m.sources.some((x) => x.messageId === s.messageId)) || shared(text, [c.title, c.summary, ...c.points].join('\n')) >= MIN_SHARED) add('card', c.id);
  for (const x of await vault.list<Message>('messages')) if (x.role === 'user' && !x.flags?.heavy && shared(text, x.text) >= MIN_SHARED) add('message', x.id);
  for (const o of await vault.list<Moment>('moments')) if (o.id !== m.id && shared(text, momentText(o)) >= MIN_SHARED) add('moment', o.id);
  return out;
}

export function buildMomentSystem(episode: string): string {
  return `You are Void's moment writer. A formative moment is one event the user remembers that still matters. You draft it from the user's own words so they can correct it. The user will keep it under the episode "${episode}".
Rules:
1. Use only what the user said. Never invent a fact, a person or a feeling. If the user did not say how it felt, what they wish had happened, or whom they blame, leave that field as an empty string.
2. Write in the user's voice ("I"), plain and short, in the language they used, including Hinglish.
3. Never diagnose, name a disorder, or give medication advice.
4. "blame": a person only if the user said they blame or hold someone responsible, using the user's own words for them. Otherwise "".
5. "sources": 1 to 4 exact quotes copied word for word from messages marked "You", each with that message's id.
6. "color": one of ${PALETTE.join(', ')} that suits the feeling. "emoji": one emoji for the feeling.
Answer with only this JSON object: {"title": string, "what": string, "felt": string, "wish": string, "blame": string, "color": string, "emoji": string, "sources": [{"id": string, "quote": string}]}`;
}

const text = (x: unknown, max = 600) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
const EMOJI = /^\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u;

/** The code checks. No real source quote, or a diagnosis word anywhere, means the answer is not used. */
export function checkMoment(x: unknown, mine: Map<string, Message>): { fields: MomentFields; sources: Moment['sources'] } | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  const sources: Moment['sources'] = [];
  for (const s of Array.isArray(o.sources) ? (o.sources as any[]).slice(0, 4) : []) {
    const m = typeof s?.id === 'string' ? mine.get(s.id) : undefined;
    const exact = m && typeof s.quote === 'string' ? findQuote(m.text, s.quote) : null;
    if (m && exact && !sources.some((y) => y.messageId === m.id && y.quote === exact)) sources.push({ messageId: m.id, quote: exact });
  }
  const f = { title: text(o.title, 80), what: text(o.what), felt: text(o.felt), wish: text(o.wish) };
  if (!sources.length || !f.what || !f.title || hasDiagnosis(Object.values(f).join('\n'))) return null;
  // Blame is the most sensitive field: kept only if the user's own words contain it.
  const said = [...mine.values()].map((m) => m.text);
  const b = text(o.blame, 80);
  const blame = b && said.some((t) => findQuote(t, b)) ? b : '';
  const color = typeof o.color === 'string' && PALETTE.includes(o.color) ? o.color : PALETTE[0];
  const emoji = (typeof o.emoji === 'string' && o.emoji.trim().match(EMOJI)?.[0]) || '·';
  return { fields: { ...f, blame, color, emoji }, sources };
}

/** One AI call. Heavy-flagged messages are never sent, and none can be the one a moment is drafted from. */
export async function draftMoment(vault: Vault, creds: Creds, messageId: string, episodeId: string): Promise<Moment> {
  const all = (await vault.list<Message>('messages')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const start = all.find((m) => m.id === messageId);
  if (!start || start.role !== 'user' || start.flags?.heavy) throw new WontDraft();
  const episode = await vault.get<{ name: string }>('episodes', episodeId);
  const upTo = all.filter((m) => m.topic === start.topic && m.role === 'user' && !m.flags?.heavy && m.createdAt <= start.createdAt).slice(-4);
  const mine = new Map(upTo.map((m) => [m.id, m]));
  const turn = upTo.map((m) => `[${m.id}] You: ${m.text}`).join('\n\n');
  const drafted = await runJson(creds, buildMomentSystem(episode?.name ?? 'my story'), [{ role: 'user', text: turn }], (x) => checkMoment(x, mine));
  const now = new Date().toISOString();
  const base: Moment = { id: rid(), episodeId, ...drafted.fields, sources: drafted.sources, mentions: [], dropped: [], byVoid: true, createdAt: now, updatedAt: now };
  const moment = { ...base, mentions: await findMentions(vault, base) };
  await vault.put('moments', moment.id, moment);
  changed();
  return moment;
}

/** A moment the user writes by hand. No AI. */
export async function createMoment(vault: Vault, episodeId: string, f: MomentFields): Promise<Moment> {
  const now = new Date().toISOString();
  const base: Moment = { id: rid(), episodeId, ...f, title: f.title.trim(), sources: [], mentions: [], dropped: [], byVoid: false, createdAt: now, updatedAt: now };
  const moment = { ...base, mentions: await findMentions(vault, base) };
  await vault.put('moments', moment.id, moment);
  changed();
  return moment;
}

const get = async (vault: Vault, id: string) => { const m = await vault.get<Moment>('moments', id); if (!m) throw new Error('No such moment'); return m; };

/** The user's own edit. Links are looked for again, except ones the user removed. */
export async function updateMoment(vault: Vault, id: string, patch: Partial<MomentFields>): Promise<Moment> {
  const cur = await get(vault, id);
  const next: Moment = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  const moment = { ...next, mentions: await findMentions(vault, next) };
  await vault.put('moments', id, moment);
  changed();
  return moment;
}

export async function removeMention(vault: Vault, id: string, kind: Mention['kind'], target: string): Promise<Moment> {
  const cur = await get(vault, id);
  const next = { ...cur, mentions: cur.mentions.filter((x) => !(x.kind === kind && x.id === target)), dropped: [...new Set([...cur.dropped, `${kind}:${target}`])] };
  await vault.put('moments', id, next); changed(); return next;
}
export async function addMention(vault: Vault, id: string, kind: Mention['kind'], target: string): Promise<Moment> {
  const cur = await get(vault, id);
  const next = { ...cur, mentions: cur.mentions.some((x) => x.kind === kind && x.id === target) ? cur.mentions : [...cur.mentions, { kind, id: target }], dropped: cur.dropped.filter((d) => d !== `${kind}:${target}`) };
  await vault.put('moments', id, next); changed(); return next;
}

export async function deleteMoment(vault: Vault, id: string): Promise<void> { await vault.remove('moments', id); changed(); }
