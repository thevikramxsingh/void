// Cards (F9): one call per session writes cards; code checks every source. New cards and updates are made automatically
// and logged so the user can Undo them (decision C35). Merging existing cards still waits for the user's Merge.
import type { Vault } from './store';
import type { Message } from './types';
import { findQuote, hasDiagnosis, runJson, type Creds } from './jobs';
import { keywordScore } from './memory';
import { dropCardThreads, linkInBackground, repointThreads } from './threads';
import { logActivity } from './activity';
import { saveWinProposals } from './wins';

export { findQuote };

export interface Source { messageId: string; quote: string }
/** A named person in a card, with the role and time they had in the user's life. A role word alone is never a person. */
export interface Entity { name: string; role: string; span: string }
export interface Tags { people: string[]; feelings: string[]; places: string[] }
export interface Card {
  id: string; title: string; summary: string; points: string[];
  sources: Source[];        // exact words, each from a real message of the user's
  tags: Tags; who?: Entity[]; createdAt: string; updatedAt: string;
}
/** `new`: a new card. `update`: new material for targetIds[0]. `merge`: the AI thinks targetIds should become one card. */
export interface CardProposal {
  id: string; kind: 'new' | 'update' | 'merge'; status: 'proposed'; targetIds: string[];
  title: string; summary: string; points: string[]; sources: Source[]; tags: Tags; who?: Entity[]; topic: string; createdAt: string;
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

/** A card run is due mid-talk after a long message, or when 3 messages are waiting, so cards appear while the user is still in Talk. */
export const LONG_MESSAGE = 200, BATCH = 3;
export const cardRunDue = (pending: Pick<Message, 'role' | 'text' | 'flags'>[]): boolean =>
  pending.length >= BATCH || pending.some((m) => m.role === 'user' && !m.flags?.heavy && m.text.length >= LONG_MESSAGE);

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
5b. "who": each named person in the card, as {"name": the name the user used, "role": e.g. "manager", "span": when, e.g. "old job, 2025 to 2026" or "now"}. Only people the user gave a name; never invent a name, and never use a role word as a name. A new manager is a different person from the old one.
6. Write in the language the user used, including Hinglish.
7. "wins": things the user got through or did well that they would be glad to be reminded of later (for example "Got through the review", "Called Mom"), in their own words. Each needs "source" (the id of a message marked "You") and "quote" (an exact quote from that message). Only real wins the user described, never praise of your own. A wish, a longing, a complaint, a feeling, a plan or a question is NOT a win (for example "I miss Bangalore", "I want to move back", "I feel stuck", "I will try to sleep early" are not wins); a win is something the user already did or got through. It is fine, and usual, to return none.
${known}
Answer with only this JSON object: {"wins": [{"text": string, "source": string, "quote": string}], "cards": [{"kind": "new" | "update" | "merge", "target"?: string, "merge"?: string[], "title": string, "summary": string, "points": string[], "sources": [{"id": string, "quote": string}], "tags": {"people": string[], "feelings": string[], "places": string[]}, "who": [{"name": string, "role": string, "span": string}]}]}`;
}

const strs = (x: unknown, max: number): string[] =>
  Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter(Boolean))].slice(0, max) : [];

type Draft = Omit<CardProposal, 'id' | 'status' | 'topic' | 'createdAt'>;

/** A person counts only if the user said the name, as a whole word, in the messages the card comes from, and it is not just a role word. */
const saidAsWord = (name: string, text: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);

export function entities(x: unknown, quoted: string): Entity[] {
  if (!Array.isArray(x)) return [];
  const out: Entity[] = [];
  for (const e of x) {
    const name = typeof e?.name === 'string' ? e.name.trim() : '';
    const role = typeof e?.role === 'string' ? e.role.trim().slice(0, 40) : '';
    const span = typeof e?.span === 'string' ? e.span.trim().slice(0, 60) : '';
    if (!name || name.length > 40 || name.toLowerCase() === role.toLowerCase()) continue;
    if (!saidAsWord(name, quoted)) continue;
    if (!out.some((o) => o.name.toLowerCase() === name.toLowerCase())) out.push({ name, role, span });
  }
  return out;
}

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
    const all = src.map((x) => sources.get(x.messageId)!.text).join('\n').toLowerCase();
    card.who = entities(c.who, all);
    if (hasDiagnosis([card.title, card.summary, ...card.points, ...card.tags.feelings].join('\n'))) continue;
    out.push(card);
  }
  return out;
}

/** Wins the user described, each with a real quote from one of their own messages. Others are dropped. */
export function checkWins(x: unknown, sources: Map<string, Message>): { text: string; messageId: string; quote: string }[] {
  const list = (x as { wins?: unknown } | null)?.wins;
  if (!Array.isArray(list)) return [];
  const out: { text: string; messageId: string; quote: string }[] = [];
  for (const w of list.slice(0, 5)) {
    const text = typeof w?.text === 'string' ? w.text.trim().slice(0, 200) : '';
    const m = typeof w?.source === 'string' ? sources.get(w.source) : undefined;
    const quote = m && typeof w.quote === 'string' ? findQuote(m.text, w.quote) : null;
    if (text && m && quote && !hasDiagnosis(text)) out.push({ text, messageId: m.id, quote });
  }
  return out;
}

const running = new Map<string, Promise<CardProposal[]>>();

/**
 * Runs at the end of a session and after a confirmed voice note. One AI call for the topic's new messages.
 * Heavy-moment messages are never sent (no drilling into a heavy moment). Results are saved only as proposals.
 * If the call fails, nothing is marked done, so the same messages go in the next run.
 */
export function extractCards(vault: Vault, creds: Creds, topic: string, opts: { auto?: boolean } = {}): Promise<CardProposal[]> {
  // One run per topic at a time: leaving Talk and starting a new topic can both end the same session.
  const cur = running.get(topic);
  if (cur) return cur;
  const p = run(vault, creds, topic, !!opts.auto)
    .catch((e) => { cardEvents.dispatchEvent(new Event('failed')); throw e; })
    .finally(() => running.delete(topic));
  running.set(topic, p);
  return p;
}

async function run(vault: Vault, creds: Creds, topic: string, auto: boolean): Promise<CardProposal[]> {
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
    const { cards: drafts, wins } = await runJson(creds, buildCardSystem(nearby), [{ role: 'user', text: turn }], (x) => {
      const cards = checkCards(x, mine, new Set(nearby.map((c) => c.id)));
      return cards ? { cards, wins: checkWins(x, mine) } : null;
    });
    await saveWinProposals(vault, wins, topic);
    const now = new Date().toISOString();
    proposals = drafts.map((d) => ({ ...d, id: rid('p'), status: 'proposed' as const, topic, createdAt: now }));
    for (const p of proposals) await vault.put('proposals', p.id, p);
    // Automatic: a new card or an update is made now, with an Undo. Joining existing cards still asks (it is the hardest to take back).
    if (auto) for (const p of proposals) if (p.kind !== 'merge') await autoKeep(vault, p, creds);
    proposals = proposals.filter((p) => !auto || p.kind === 'merge');
  }
  if (pending.length) {
    const prev = await vault.get<CardRun>('cardRuns', topic);
    await vault.put<CardRun>('cardRuns', topic, { topic, done: [...(prev?.done ?? []), ...pending.map((m) => m.id)] });
  }
  if (proposals.length) changed();
  return proposals;
}

/** Keep a proposal on the user's behalf and log it, so it shows as "Void added…" with an Undo. */
async function autoKeep(vault: Vault, p: CardProposal, creds: Creds): Promise<void> {
  const before = p.kind === 'update' ? await vault.get<Card>('cards', p.targetIds[0]) : undefined;
  const card = await keepProposal(vault, p, undefined, creds);
  await logActivity(vault, before
    ? { kind: 'card-update', text: `Added to your card "${card.title}"`, cardId: card.id, before }
    : { kind: 'card-new', text: `New card: "${card.title}"`, cardId: card.id });
}

export async function listProposals(vault: Vault): Promise<CardProposal[]> {
  return (await vault.list<CardProposal>('proposals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function listCards(vault: Vault): Promise<Card[]> {
  return (await vault.list<Card>('cards')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

const unionWho = (xs: Entity[]) => xs.filter((e, i) => xs.findIndex((o) => o.name.toLowerCase() === e.name.toLowerCase()) === i);
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];
const unionSources = (a: Source[], b: Source[]) => [...a, ...b.filter((s) => !a.some((x) => x.messageId === s.messageId && x.quote === s.quote))];
const unionTags = (a: Tags, b: Tags): Tags => ({ people: union(a.people, b.people), feelings: union(a.feelings, b.feelings), places: union(a.places, b.places) });

/**
 * The user's Keep (with their edits, if any). This is the only place a card is created or changed from a proposal.
 * With `creds`, the kept card then goes to the thread job (F10) in the background. It lives here, not in a screen,
 * so every way of keeping a card gets its links proposed.
 */
export async function keepProposal(vault: Vault, p: CardProposal, edits?: CardEdits, creds?: Creds | null): Promise<Card> {
  const e = edits ?? { title: p.title, summary: p.summary, points: p.points };
  const now = new Date().toISOString();
  const targets = (await Promise.all(p.targetIds.map((id) => vault.get<Card>('cards', id)))).filter((c): c is Card => !!c);
  let card: Card;
  if (p.kind === 'new' || !targets.length) {
    card = { id: rid('c'), title: e.title, summary: e.summary, points: e.points, sources: p.sources, tags: p.tags, who: p.who ?? [], createdAt: now, updatedAt: now };
  } else {
    const [base, ...rest] = targets;
    card = { ...base, title: e.title, summary: e.summary, updatedAt: now,
      points: union(targets.reduce<string[]>((a, c) => union(a, c.points), []), e.points),
      sources: unionSources(targets.reduce<Source[]>((a, c) => unionSources(a, c.sources), []), p.sources),
      tags: unionTags(targets.reduce<Tags>((a, c) => unionTags(a, c.tags), base.tags), p.tags),
      who: unionWho([...targets.flatMap((c) => c.who ?? []), ...(p.who ?? [])]) };
    for (const r of rest) await vault.remove('cards', r.id);
    if (rest.length) await repointThreads(vault, rest.map((r) => r.id), card.id);
  }
  await vault.put('cards', card.id, card);
  await vault.remove('proposals', p.id);
  changed();
  if (creds) linkInBackground(vault, creds, card.id);
  return card;
}

/** The user's own Merge: fold a proposal into a card they pick. The card keeps its title and summary. */
export async function mergeProposalInto(vault: Vault, p: CardProposal, cardId: string, edits?: CardEdits, creds?: Creds | null): Promise<Card> {
  const base = await vault.get<Card>('cards', cardId);
  if (!base) throw new Error('No such card');
  const e = edits ?? { title: p.title, summary: p.summary, points: p.points };
  const card: Card = { ...base, updatedAt: new Date().toISOString(), points: union(base.points, e.points),
    sources: unionSources(base.sources, p.sources), tags: unionTags(base.tags, p.tags), who: unionWho([...(base.who ?? []), ...(p.who ?? [])]) };
  await vault.put('cards', card.id, card);
  await vault.remove('proposals', p.id);
  changed();
  if (creds) linkInBackground(vault, creds, card.id);
  return card;
}

export async function dismissProposal(vault: Vault, id: string): Promise<void> {
  await vault.remove('proposals', id);
  changed();
}

/** The user's own edit of a card, from the Board. */
export async function updateCard(vault: Vault, id: string, e: CardEdits): Promise<void> {
  const c = await vault.get<Card>('cards', id);
  if (!c || !e.title.trim()) return;
  await vault.put('cards', id, { ...c, title: e.title.trim(), summary: e.summary.trim(), points: e.points.map((x) => x.trim()).filter(Boolean), updatedAt: new Date().toISOString() });
  changed();
}

/** Delete a card and every thread that touched it. Used by the user's Delete and by Undo of a new card. The talk it came from stays. */
export async function deleteCard(vault: Vault, id: string): Promise<void> {
  await vault.remove('cards', id);
  await dropCardThreads(vault, id);
  changed();
}

/** Undo of an automatic update: put the card back as it was. */
export async function restoreCard(vault: Vault, before: Card): Promise<void> {
  await vault.put('cards', before.id, before);
  changed();
}
