// Cards (F9): one call per session proposes cards; code checks every source; nothing becomes a card without the user's Keep.
import type { Vault } from './store';
import type { Message } from './types';
import { hasDiagnosis, runJson, type Creds } from './jobs';
import { keywordScore } from './memory';

export interface Source { messageId: string; quote: string }
export interface Tags { people: string[]; feelings: string[]; places: string[] }
export interface Card {
  id: string; title: string; summary: string; points: string[];
  sources: Source[];        // exact words, each from a real message of the user's
  tags: Tags; createdAt: string; updatedAt: string;
}
/** `new`: a new card. `update`: new material for targetIds[0]. `merge`: the AI thinks targetIds should become one card. */
export interface CardProposal {
  id: string; kind: 'new' | 'update' | 'merge'; status: 'proposed'; targetIds: string[];
  title: string; summary: string; points: string[]; sources: Source[]; tags: Tags; topic: string; createdAt: string;
}
export interface CardEdits { title: string; summary: string; points: string[] }

/** Which messages of a topic have already been through the card job, so they are never proposed twice. */
interface CardRun { topic: string; done: string[] }

/** Screens listen here so the tray updates when a background run finishes. */
export const cardEvents = new EventTarget();
const changed = () => cardEvents.dispatchEvent(new Event('change'));

const rid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const NEARBY = 20;

/** Messages of the topic not yet through the card job, oldest first. */
export async function pendingMessages(vault: Vault, topic: string): Promise<Message[]> {
  const run = await vault.get<CardRun>('cardRuns', topic);
  const done = new Set(run?.done ?? []);
  return (await vault.list<Message>('messages')).filter((m) => m.topic === topic && !done.has(m.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function buildCardSystem(cards: Pick<Card, 'id' | 'title' | 'summary'>[]): string {
  const known = cards.length
    ? `Cards the user already keeps (id: title. summary):\n${cards.map((c) => `- ${c.id}: ${c.title}. ${c.summary.slice(0, 200)}`).join('\n')}`
    : 'The user has no cards yet.';
  return `You are Void's card writer. A card holds ONE issue from what the user said, so they can see it later and bring it to therapy.
Rules:
1. One issue per card. Only real issues the user talked about, not small talk. It is fine to return no cards.
2. Use the user's own words for the title and labels. Never diagnose, name a disorder, or give medication advice.
3. Every card needs sources: the id of a message marked "You" and an exact quote copied word for word from that message. Never quote Void.
4. If the issue is already one of the user's cards, return kind "update" with "target" set to that card's id, and the card as it should read now. If the issue shows that two or more existing cards are really one, return kind "merge" with "merge" set to their ids. Otherwise kind "new".
5. Tags: people (as the user names them, e.g. "manager", "Riya"), feelings (the user's own words), places.
6. Write in the language the user used, including Hinglish.
${known}
Answer with only this JSON object: {"cards": [{"kind": "new" | "update" | "merge", "target"?: string, "merge"?: string[], "title": string, "summary": string, "points": string[], "sources": [{"id": string, "quote": string}], "tags": {"people": string[], "feelings": string[], "places": string[]}}]}`;
}

/** Finds the quote in the message, ignoring case, spacing and punctuation, and returns the message's exact words. */
export function findQuote(text: string, quote: string): string | null {
  const words = quote.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean);
  if (!words.length) return null;
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]"));
  const m = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${esc.join("[^\\p{L}\\p{N}'’]+")}(?![\\p{L}\\p{N}])`, 'iu'));
  return m ? m[0] : null;
}

const strs = (x: unknown, max: number): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean))].slice(0, max) : [];

type Draft = Omit<CardProposal, 'id' | 'status' | 'topic' | 'createdAt'>;

/** The code checks. A card whose ids or quotes don't exist is dropped; the rest of the answer still counts. */
export function checkCards(x: unknown, sources: Map<string, Message>, cardIds: Set<string>): Draft[] | null {
  const o = x as any;
  if (!o || !Array.isArray(o.cards)) return null;
  const out: Draft[] = [];
  for (const c of o.cards) {
    if (!c || typeof c.title !== 'string' || !c.title.trim() || typeof c.summary !== 'string') continue;
    const kind = c.kind === 'update' || c.kind === 'merge' ? c.kind : 'new';
    const targetIds = kind === 'update' ? strs([c.target], 1) : kind === 'merge' ? strs(c.merge, 10) : [];
    if (kind === 'update' && targetIds.length !== 1) continue;
    if (kind === 'merge' && targetIds.length < 2) continue;
    if (!targetIds.every((id) => cardIds.has(id))) continue;
    const src: Source[] = []; let bad = !Array.isArray(c.sources) || !c.sources.length;
    for (const s of bad ? [] : c.sources) {
      const m = typeof s?.id === 'string' ? sources.get(s.id) : undefined;
      const exact = m && typeof s.quote === 'string' ? findQuote(m.text, s.quote) : null;
      if (!m || !exact) { bad = true; break; }
      if (!src.some((y) => y.messageId === m.id && y.quote === exact)) src.push({ messageId: m.id, quote: exact });
    }
    if (bad) continue;
    const t = c.tags ?? {};
    const card: Draft = { kind, targetIds, title: c.title.trim(), summary: c.summary.trim(), points: strs(c.points, 12), sources: src,
      tags: { people: strs(t.people, 8), feelings: strs(t.feelings, 8), places: strs(t.places, 8) } };
    if (hasDiagnosis([card.title, card.summary, ...card.points, ...card.tags.feelings].join('\n'))) continue;
    out.push(card);
  }
  return out;
}

const running = new Map<string, Promise<CardProposal[]>>();

/**
 * Runs at the end of a session and after a confirmed voice note. One AI call for the topic's new messages.
 * Heavy-moment messages are never sent (no drilling into a heavy moment). Results are saved only as proposals.
 * If the call fails, nothing is marked done, so the same messages go in the next run.
 */
export function extractCards(vault: Vault, creds: Creds, topic: string): Promise<CardProposal[]> {
  // One run per topic at a time: leaving Talk and starting a new topic can both end the same session.
  const cur = running.get(topic);
  if (cur) return cur;
  const p = run(vault, creds, topic)
    .catch((e) => { cardEvents.dispatchEvent(new Event('failed')); throw e; })
    .finally(() => running.delete(topic));
  running.set(topic, p);
  return p;
}

async function run(vault: Vault, creds: Creds, topic: string): Promise<CardProposal[]> {
  const pending = await pendingMessages(vault, topic);
  const send = pending.filter((m) => !m.flags?.heavy);
  const mine = new Map(send.filter((m) => m.role === 'user').map((m) => [m.id, m]));
  let proposals: CardProposal[] = [];
  if (mine.size) {
    const cards = await vault.list<Card>('cards');
    const all = [...mine.values()].map((m) => m.text).join('\n');
    const nearby = cards.length <= NEARBY ? cards
      : [...cards].sort((a, b) => keywordScore(all, `${b.title} ${b.summary}`) - keywordScore(all, `${a.title} ${a.summary}`)).slice(0, NEARBY);
    const turn = send.map((m) => `[${m.id}] ${m.role === 'user' ? 'You' : 'Void'}: ${m.text}`).join('\n\n');
    const drafts = await runJson(creds, buildCardSystem(nearby), [{ role: 'user', text: turn }], (x) => checkCards(x, mine, new Set(nearby.map((c) => c.id))));
    const now = new Date().toISOString();
    proposals = drafts.map((d) => ({ ...d, id: rid('p'), status: 'proposed' as const, topic, createdAt: now }));
    for (const p of proposals) await vault.put('proposals', p.id, p);
  }
  if (pending.length) {
    const prev = await vault.get<CardRun>('cardRuns', topic);
    await vault.put<CardRun>('cardRuns', topic, { topic, done: [...(prev?.done ?? []), ...pending.map((m) => m.id)] });
  }
  if (proposals.length) changed();
  return proposals;
}

export async function listProposals(vault: Vault): Promise<CardProposal[]> {
  return (await vault.list<CardProposal>('proposals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function listCards(vault: Vault): Promise<Card[]> {
  return (await vault.list<Card>('cards')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
const unionSources = (a: Source[], b: Source[]) => [...a, ...b.filter((s) => !a.some((x) => x.messageId === s.messageId && x.quote === s.quote))];
const unionTags = (a: Tags, b: Tags): Tags => ({ people: union(a.people, b.people), feelings: union(a.feelings, b.feelings), places: union(a.places, b.places) });

/** The user's Keep (with their edits, if any). This is the only place a card is created or changed from a proposal. */
export async function keepProposal(vault: Vault, p: CardProposal, edits?: CardEdits): Promise<Card> {
  const e = edits ?? { title: p.title, summary: p.summary, points: p.points };
  const now = new Date().toISOString();
  const targets = (await Promise.all(p.targetIds.map((id) => vault.get<Card>('cards', id)))).filter((c): c is Card => !!c);
  let card: Card;
  if (p.kind === 'new' || !targets.length) {
    card = { id: rid('c'), title: e.title, summary: e.summary, points: e.points, sources: p.sources, tags: p.tags, createdAt: now, updatedAt: now };
  } else {
    const [base, ...rest] = targets;
    card = { ...base, title: e.title, summary: e.summary, updatedAt: now,
      points: union(targets.reduce<string[]>((a, c) => union(a, c.points), []), e.points),
      sources: unionSources(targets.reduce<Source[]>((a, c) => unionSources(a, c.sources), []), p.sources),
      tags: unionTags(targets.reduce<Tags>((a, c) => unionTags(a, c.tags), base.tags), p.tags) };
    for (const r of rest) await vault.remove('cards', r.id);
  }
  await vault.put('cards', card.id, card);
  await vault.remove('proposals', p.id);
  changed();
  return card;
}

/** The user's own Merge: fold a proposal into a card they pick. The card keeps its title and summary. */
export async function mergeProposalInto(vault: Vault, p: CardProposal, cardId: string, edits?: CardEdits): Promise<Card> {
  const base = await vault.get<Card>('cards', cardId);
  if (!base) throw new Error('No such card');
  const e = edits ?? { title: p.title, summary: p.summary, points: p.points };
  const card: Card = { ...base, updatedAt: new Date().toISOString(), points: union(base.points, e.points),
    sources: unionSources(base.sources, p.sources), tags: unionTags(base.tags, p.tags) };
  await vault.put('cards', card.id, card);
  await vault.remove('proposals', p.id);
  changed();
  return card;
}

export async function dismissProposal(vault: Vault, id: string): Promise<void> {
  await vault.remove('proposals', id);
  changed();
}
