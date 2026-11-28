// Threads (F10): links between cards. When a card is made, the memory index picks the few most similar cards (free),
// then one small call judges only those pairs. Threads are made automatically and logged for Undo (decision C35);
// the user's own threads need no AI.
import type { Vault } from './store';
import type { Card } from './cards';
import { logActivity } from './activity';
import { findQuote, hasDiagnosis, runJson, type Creds } from './jobs';
import { cosine, keywordScore } from './memory';
import { embedTexts } from './providers';

export type ThreadKind = 'person' | 'feeling' | 'place' | 'pattern';
/** `a` and `b` are card ids. `quotes[0]` is the exact words from card `a`, `quotes[1]` from card `b` (empty for the user's own threads). */
export interface Thread {
  id: string; a: string; b: string; kind: ThreadKind | 'own'; label: string; reason: string; quotes: [string, string];
  by: 'void' | 'user'; createdAt: string; updatedAt: string;
}
export interface ThreadProposal {
  id: string; a: string; b: string; kind: ThreadKind; label: string; reason: string; quotes: [string, string];
  status: 'proposed'; createdAt: string;
}
/** A pair the job has already judged, with each card's `updatedAt` at the time. Judged again only when a card changes. */
interface Judged { id: string; at: Record<string, string> }
/** A pair the user dismissed. Never proposed again. */
interface Dismissed { id: string }
interface CardVec { id: string; updatedAt: string; vec: number[] }
/** The card's `updatedAt` the last time the thread job ran for it, so a card kept while the job failed gets a run later. */
interface LinkRun { id: string; updatedAt: string }

export const threadEvents = new EventTarget();
const changed = () => threadEvents.dispatchEvent(new Event('change'));
const rid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/** How many cards one call judges (agent plan: 3 to 5). */
export const CANDIDATES = 5;
const KINDS: ThreadKind[] = ['person', 'feeling', 'place', 'pattern'];

/** The card's own words, field by field. A thread's quote must come from one of these. */
const fields = (c: Card) => [c.title, c.summary, ...c.points, ...c.sources.map((s) => s.quote)];
const cardText = (c: Card) => fields(c).join('. ');
const quoteIn = (c: Card, q: unknown) => {
  if (typeof q !== 'string') return null;
  for (const f of fields(c)) { const hit = findQuote(f, q); if (hit) return hit; }
  return null;
};

/** Pairs that are never sent: already threaded, already proposed, dismissed, or judged with neither card changed since. */
async function settledWith(vault: Vault, card: Card, cards: Map<string, Card>): Promise<Set<string>> {
  const out = new Set<string>();
  const other = (a: string, b: string) => (a === card.id ? b : b === card.id ? a : null);
  for (const t of [...await vault.list<Thread>('threads'), ...await vault.list<ThreadProposal>('threadProposals')]) {
    const o = other(t.a, t.b); if (o) out.add(o);
  }
  for (const d of await vault.list<Dismissed>('threadDismissed')) {
    const [a, b] = d.id.split('|'); const o = other(a, b); if (o) out.add(o);
  }
  for (const j of await vault.list<Judged>('threadJudged')) {
    const [a, b] = j.id.split('|'); const o = other(a, b);
    if (o && j.at[card.id] === card.updatedAt && j.at[o] === cards.get(o)?.updatedAt) out.add(o);
  }
  return out;
}

const tagSet = (c: Card) => new Set([...c.tags.people, ...c.tags.feelings, ...c.tags.places].map((t) => t.toLowerCase()));

/**
 * The memory-index step (no chat call): every other card if there are few, else the CANDIDATES most similar.
 * Similarity is embedding cosine when the provider has embeddings, otherwise shared words plus shared tags.
 * No threshold: the call decides whether a pair is linked, this only decides which pairs it sees.
 */
export async function pickCandidates(vault: Vault, creds: Creds | null, card: Card): Promise<Card[]> {
  const all = new Map((await vault.list<Card>('cards')).map((c) => [c.id, c]));
  const settled = await settledWith(vault, card, all);
  const pool = [...all.values()].filter((c) => c.id !== card.id && !settled.has(c.id));
  if (pool.length <= CANDIDATES) return pool;
  const vecs = creds ? await cardVectors(vault, creds, [card, ...pool]) : new Map<string, number[]>();
  const mine = vecs.get(card.id), myTags = tagSet(card), text = cardText(card);
  const score = (c: Card) => {
    const v = vecs.get(c.id);
    if (mine && v) return cosine(mine, v);
    const shared = [...tagSet(c)].filter((t) => myTags.has(t)).length;
    return keywordScore(text, cardText(c)) + 0.25 * shared;
  };
  const recent = (c: Card) => 1 - Math.min(0.3, 0.1 * ((Date.parse(card.createdAt) - Date.parse(c.createdAt)) / (365 * 864e5)));
  return pool.map((c) => [c, score(c) * recent(c)] as const).sort((x, y) => y[1] - x[1]).slice(0, CANDIDATES).map(([c]) => c);
}

/** Card embeddings, kept in the vault and redone only when a card changes. Best effort: on failure, cards rank by words. */
async function cardVectors(vault: Vault, creds: Creds, cards: Card[]): Promise<Map<string, number[]>> {
  const have = new Map((await vault.list<CardVec>('cardVectors')).map((v) => [v.id, v]));
  const out = new Map<string, number[]>();
  const missing: Card[] = [];
  for (const c of cards) { const v = have.get(c.id); if (v && v.updatedAt === c.updatedAt) out.set(c.id, v.vec); else missing.push(c); }
  const batch = missing.slice(0, 100); // one request; any beyond this get vectors on a later run
  if (!batch.length) return out;
  try {
    const vecs = await embedTexts(creds.provider, creds.apiKey, batch.map((c) => cardText(c).slice(0, 2000)), creds.fetchImpl ?? fetch);
    for (const [i, c] of batch.entries()) { out.set(c.id, vecs[i]); await vault.put<CardVec>('cardVectors', c.id, { id: c.id, updatedAt: c.updatedAt, vec: vecs[i] }); }
  } catch { /* no embeddings on this provider or the call failed: score() falls back to words and tags */ }
  return out;
}

export function buildThreadSystem(): string {
  return `You are Void's thread finder. The user keeps cards about what is going on in their life. You link a new card to other cards that share something.
Rules:
1. For each other card, decide if it shares a person, a feeling, a place or a pattern with the new card. Only clear, specific links. It is fine to return none.
1b. Kind "person" means the SAME named person, listed under "People" on both cards. A shared role word such as "manager" is never enough: a new manager is a different person. Kind "pattern" joins cards across different people or years when the same feeling or situation repeats (for example dread before reviews with an old manager and with a new one). Cards show the date they were made; an old card is history, so say so ("two years ago") in the reason and never present it as current.
2. "label" is short and in the user's own words, like "same person: manager" or "sleep".
3. "reason" is one sentence that quotes both cards. "quotes.new" is words copied exactly from the new card, "quotes.other" words copied exactly from the other card.
4. Never diagnose, name a disorder, or give medication advice.
5. Write in the language the cards use, including Hinglish.
Answer with only this JSON object: {"threads": [{"with": string, "kind": "person" | "feeling" | "place" | "pattern", "label": string, "reason": string, "quotes": {"new": string, "other": string}}]}`;
}

const show = (c: Card) => `[${c.id}] (${c.createdAt.slice(0, 10)}) ${c.title}. ${c.summary}${c.who?.length ? `\nPeople: ${c.who.map((w) => `${w.name} (${w.role}${w.span ? `, ${w.span}` : ''})`).join('; ')}` : ''}${c.points.length ? `\nPoints: ${c.points.join('; ')}` : ''}${c.sources.length ? `\nThe user's words: ${c.sources.map((s) => `"${s.quote}"`).join(' ')}` : ''}`;

type Draft = Omit<ThreadProposal, 'id' | 'status' | 'createdAt'>;

/** The same named person on both cards (case does not matter). */
export const sharedPerson = (a: Card, b: Card) => (a.who ?? []).some((x) => (b.who ?? []).some((y) => x.name.toLowerCase() === y.name.toLowerCase()));

/** The code checks. A link to a card that was not sent, a quote not in its card, or a diagnosis word drops that link only. */
export function checkThreads(x: unknown, card: Card, candidates: Map<string, Card>): Draft[] | null {
  const o = x as any;
  if (!o || !Array.isArray(o.threads)) return null;
  const out: Draft[] = [];
  for (const t of o.threads) {
    const other = typeof t?.with === 'string' ? candidates.get(t.with) : undefined;
    if (!other || out.some((d) => d.b === other.id)) continue;
    const kind = KINDS.includes(t.kind) ? t.kind as ThreadKind : null;
    const label = typeof t.label === 'string' ? t.label.trim().slice(0, 60) : '';
    const reason = typeof t.reason === 'string' ? t.reason.trim().slice(0, 400) : '';
    if (!kind || !label || !reason) continue;
    const qa = quoteIn(card, t.quotes?.new), qb = quoteIn(other, t.quotes?.other);
    if (!qa || !qb) continue;
    if (kind === 'person' && !sharedPerson(card, other)) continue; // a role word alone is not a person
    if (hasDiagnosis(`${label}\n${reason}`)) continue;
    out.push({ a: card.id, b: other.id, kind, label, reason, quotes: [qa, qb] });
  }
  return out;
}

const running = new Map<string, Promise<ThreadProposal[]>>();

/** Runs when a card is kept. One call for at most CANDIDATES pairs, none if there is nothing new to judge. Results are only proposals. */
export function linkCard(vault: Vault, creds: Creds, cardId: string, opts: { auto?: boolean } = {}): Promise<ThreadProposal[]> {
  const cur = running.get(cardId);
  if (cur) return cur.then(() => linkCard(vault, creds, cardId, opts)); // the card may have changed while that run was going
  // Every failed run tells the tray itself, so no caller (Keep, or the retry when the Board opens) can drop it silently.
  const p = run(vault, creds, cardId, !!opts.auto)
    .catch((e) => { threadEvents.dispatchEvent(new Event('failed')); throw e; })
    .finally(() => running.delete(cardId));
  running.set(cardId, p);
  return p;
}

/** Fire and forget, for Keep. A failure is shown in the tray (by linkCard), and the card gets another run when the Board next opens. */
export function linkInBackground(vault: Vault, creds: Creds, cardId: string): void {
  linkCard(vault, creds, cardId, { auto: true }).catch(() => { /* already reported by linkCard */ });
}

async function run(vault: Vault, creds: Creds, cardId: string, auto: boolean): Promise<ThreadProposal[]> {
  const card = await vault.get<Card>('cards', cardId);
  if (!card) return [];
  const candidates = await pickCandidates(vault, creds, card);
  let proposals: ThreadProposal[] = [];
  if (candidates.length) {
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const turn = `New card:\n${show(card)}\n\nOther cards:\n${candidates.map(show).join('\n\n')}`;
    const answered = await runJson(creds, buildThreadSystem(), [{ role: 'user', text: turn }], (x) => checkThreads(x, card, byId));
    // The call took seconds. The user may have deleted or undone this card, or a candidate, meanwhile: look again before writing anything.
    if (!(await vault.get<Card>('cards', card.id))) { await dropCardThreads(vault, card.id); return []; }
    const alive = new Set((await vault.list<Card>('cards')).map((c) => c.id));
    const drafts = answered.filter((d) => alive.has(d.b));
    const now = new Date().toISOString();
    proposals = drafts.map((d) => ({ ...d, id: rid('tp'), status: 'proposed' as const, createdAt: now }));
    for (const p of proposals) await vault.put('threadProposals', p.id, p);
    if (auto) { for (const p of proposals) await autoKeep(vault, p); proposals = []; }
    for (const c of candidates.filter((x) => alive.has(x.id))) await vault.put<Judged>('threadJudged', pairKey(card.id, c.id), { id: pairKey(card.id, c.id), at: { [card.id]: card.updatedAt, [c.id]: c.updatedAt } });
  }
  await vault.put<LinkRun>('linkRuns', card.id, { id: card.id, updatedAt: card.updatedAt });
  if (proposals.length) changed();
  return proposals;
}

/** Cards kept while the thread job could not run (failed call, closed tab). Run one by one when the Board opens. */
export async function linkPending(vault: Vault, creds: Creds): Promise<void> {
  const runs = new Map((await vault.list<LinkRun>('linkRuns')).map((r) => [r.id, r.updatedAt]));
  const todo = (await vault.list<Card>('cards')).filter((c) => runs.get(c.id) !== c.updatedAt).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const c of todo) await linkCard(vault, creds, c.id, { auto: true });
}

/** Keep a proposed thread on the user's behalf and log it, so it shows as "Void linked…" with an Undo. */
async function autoKeep(vault: Vault, p: ThreadProposal): Promise<void> {
  const t = await keepThreadProposal(vault, p);
  const title = async (id: string) => (await vault.get<Card>('cards', id))?.title ?? 'a card';
  await logActivity(vault, { kind: 'thread-new', text: `Linked "${await title(p.a)}" and "${await title(p.b)}": ${t.label}`, threadId: t.id, pair: [p.a, p.b] });
}

export async function listThreads(vault: Vault): Promise<Thread[]> {
  return (await vault.list<Thread>('threads')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
export async function listThreadProposals(vault: Vault): Promise<ThreadProposal[]> {
  return (await vault.list<ThreadProposal>('threadProposals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** The user's Keep, optionally with their own label. The only place a Void thread is created. */
export async function keepThreadProposal(vault: Vault, p: ThreadProposal, label?: string): Promise<Thread> {
  const now = new Date().toISOString();
  const t: Thread = { id: rid('t'), a: p.a, b: p.b, kind: p.kind, label: label?.trim() || p.label, reason: p.reason, quotes: p.quotes, by: 'void', createdAt: now, updatedAt: now };
  await vault.put('threads', t.id, t);
  await vault.remove('threadProposals', p.id);
  changed();
  return t;
}

export async function dismissThreadProposal(vault: Vault, id: string): Promise<void> {
  const p = await vault.get<ThreadProposal>('threadProposals', id);
  if (p) await vault.put<Dismissed>('threadDismissed', pairKey(p.a, p.b), { id: pairKey(p.a, p.b) });
  await vault.remove('threadProposals', id);
  changed();
}

/** A thread the user draws by hand, card to card. No AI. */
export async function drawThread(vault: Vault, a: string, b: string, label: string): Promise<Thread> {
  if (a === b) throw new Error('A thread joins two different cards.');
  if (!(await vault.get<Card>('cards', a)) || !(await vault.get<Card>('cards', b))) throw new Error('No such card');
  const now = new Date().toISOString();
  const t: Thread = { id: rid('t'), a, b, kind: 'own', label: label.trim().slice(0, 60) || 'linked by me', reason: '', quotes: ['', ''], by: 'user', createdAt: now, updatedAt: now };
  await vault.put('threads', t.id, t);
  changed();
  return t;
}

export async function renameThread(vault: Vault, id: string, label: string): Promise<void> {
  const t = await vault.get<Thread>('threads', id);
  if (!t || !label.trim()) return;
  await vault.put('threads', id, { ...t, label: label.trim().slice(0, 60), updatedAt: new Date().toISOString() });
  changed();
}

/** Unlink. A thread Void made is remembered as dismissed, so the same pair is never linked again. */
export async function removeThread(vault: Vault, id: string): Promise<void> {
  const t = await vault.get<Thread>('threads', id);
  if (t?.by === 'void') await vault.put<Dismissed>('threadDismissed', pairKey(t.a, t.b), { id: pairKey(t.a, t.b) });
  await vault.remove('threads', id);
  changed();
}

/** A card is gone: its threads, thread proposals, vectors and run marks go with it. */
export async function dropCardThreads(vault: Vault, cardId: string): Promise<void> {
  for (const coll of ['threads', 'threadProposals'] as const) {
    for (const t of await vault.list<Thread | ThreadProposal>(coll)) if (t.a === cardId || t.b === cardId) await vault.remove(coll, t.id);
  }
  await vault.remove('cardVectors', cardId); await vault.remove('linkRuns', cardId);
  for (const coll of ['threadJudged', 'threadDismissed'] as const) {
    for (const j of await vault.list<{ id: string }>(coll)) if (j.id.split('|').includes(cardId)) await vault.remove(coll, j.id);
  }
  changed();
}

/**
 * When cards are folded into one (an AI merge on Keep), their threads and thread proposals move to the card that stays.
 * A thread that would now join the card to itself, or repeat another thread with the same label, is dropped.
 */
export async function repointThreads(vault: Vault, gone: string[], into: string): Promise<void> {
  const g = new Set(gone);
  const move = (id: string) => (g.has(id) ? into : id);
  for (const coll of ['threads', 'threadProposals'] as const) {
    const all = await vault.list<Thread | ThreadProposal>(coll);
    const seen = new Set(all.filter((t) => !g.has(t.a) && !g.has(t.b)).map((t) => `${pairKey(t.a, t.b)}|${t.label}`));
    for (const t of all) {
      if (!g.has(t.a) && !g.has(t.b)) continue;
      const a = move(t.a), b = move(t.b), key = `${pairKey(a, b)}|${t.label}`;
      if (a === b || seen.has(key)) { await vault.remove(coll, t.id); continue; }
      seen.add(key);
      await vault.put(coll, t.id, { ...t, a, b });
    }
  }
  // A pair the user dismissed stays dismissed against the card that stays.
  for (const d of await vault.list<Dismissed>('threadDismissed')) {
    const [a, b] = d.id.split('|');
    if (!g.has(a) && !g.has(b)) continue;
    await vault.remove('threadDismissed', d.id);
    if (move(a) !== move(b)) await vault.put<Dismissed>('threadDismissed', pairKey(move(a), move(b)), { id: pairKey(move(a), move(b)) });
  }
  for (const id of gone) { await vault.remove('cardVectors', id); await vault.remove('linkRuns', id); }
  changed();
}

/** Board layout: where the user pinned each card. Cards without a place get one on a grid. */
export interface Layout { positions: Record<string, { x: number; y: number }> }
export const NOTE_W = 240, NOTE_H = 150;
export async function loadLayout(vault: Vault): Promise<Layout> { return (await vault.get<Layout>('boardLayout', 'main')) ?? { positions: {} }; }
export async function saveLayout(vault: Vault, l: Layout): Promise<void> { await vault.put('boardLayout', 'main', l); }
export function placeCards(cards: Card[], l: Layout): Record<string, { x: number; y: number }> {
  const out: Record<string, { x: number; y: number }> = {};
  const taken = new Set(Object.values(l.positions).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`));
  let slot = 0;
  // Oldest first, so a new card lands after the ones already on the board.
  for (const c of [...cards].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const p = l.positions[c.id];
    if (p) { out[c.id] = p; continue; }
    let q: { x: number; y: number };
    do { q = { x: 40 + (slot % 3) * (NOTE_W + 120), y: 40 + Math.floor(slot / 3) * (NOTE_H + 110) }; slot++; } while (taken.has(`${q.x},${q.y}`));
    taken.add(`${q.x},${q.y}`);
    out[c.id] = q;
  }
  return out;
}
