// Chapters and episodes (F13): the main topics of the user's story, each split into episodes that hold cards.
// One AI call proposes them from the kept cards; code checks every proposal quotes the user's own words.
// Nothing becomes a chapter until the user keeps it (a chapter is a label about the user, so it always asks first, C35).
import type { Vault } from './store';
import type { Message } from './types';
import { findQuote, hasDiagnosis, runJson, type Creds } from './jobs';
import { listCards, type Card } from './cards';

export interface Chapter { id: string; name: string; description: string; order: number; selfClaimed?: boolean; quote?: string; createdAt: string }
export interface Episode { id: string; chapterId: string; name: string; order: number; cardIds: string[] }
export interface EpisodeDraft { name: string; cardIds: string[] }
export interface ChapterProposal {
  id: string; name: string; selfClaimed: boolean;
  /** The user's own words that explain this proposal. Never empty. */
  quote: string; episodes: EpisodeDraft[]; status: 'proposed'; createdAt: string;
}
/** Which cards the last run looked at, and which proposal names the user already kept or dismissed (never offered twice). */
interface ChapterRun { cardIds: string[]; handled: string[] }

export const chapterEvents = new EventTarget();
const changed = () => chapterEvents.dispatchEvent(new Event('change'));
const rid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const lc = (s: string) => s.trim().toLowerCase();

/** "About 5 kept cards" (PRD F13). */
export const MIN_CARDS = 5;

export class NeedCards extends Error { constructor() { super('Void needs a few cards first. Talk a little, and cards will appear.'); } }

const byOrder = <T extends { order: number }>(xs: T[]) => xs.sort((a, b) => a.order - b.order);
export async function listChapters(vault: Vault): Promise<Chapter[]> {
  return byOrder(await vault.list<Chapter>('chapters')).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
}
export async function listEpisodes(vault: Vault, chapterId?: string): Promise<Episode[]> {
  const all = await vault.list<Episode>('episodes');
  return byOrder(chapterId ? all.filter((e) => e.chapterId === chapterId) : all);
}
export async function listChapterProposals(vault: Vault): Promise<ChapterProposal[]> {
  return (await vault.list<ChapterProposal>('chapterProposals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function buildChapterSystem(cards: Card[]): string {
  const lines = cards.map((c) => `- ${c.id}: ${c.title}. ${c.summary}${c.tags.people.length ? ' People: ' + c.tags.people.join(', ') + '.' : ''}${c.sources.length ? ' Said: ' + c.sources.map((s) => `"${s.quote}"`).join(' ') : ''}`).join('\n');
  return `You are Void's chapter writer. Chapters are the main topics a therapist would keep coming back to in this person's story, for example "Familia" (with episodes such as Childhood, Teen years, College years), "Love life", "Work". They differ for every person.
Rules:
1. Propose 2 to 6 chapters that group the cards. Use the user's own words for names. Never diagnose, name a disorder, or give medication advice.
2. Every chapter needs "quote": words copied exactly, word for word, from something the user said (a "Said" quote below). It shows why the chapter exists.
3. Give a chapter a self-claimed label (for example "People pleasing", "Insecurities") only if the user used such words or clearly said the same thing about themselves. Then set "selfClaimed" to true and quote it. Never put a label on the user that they did not say.
4. "episodes" are stages or parts of the chapter in time or theme, each with the ids of the cards that belong ("cards"). Use episodes only when the cards show them; otherwise leave "episodes" empty and list the cards on the chapter.
5. Use only card ids listed below. A card may sit in one chapter only.
6. Write in the language the user used, including Hinglish.
Cards (id: title. summary):
${lines}
Answer with only this JSON object: {"chapters": [{"name": string, "quote": string, "selfClaimed": boolean, "cards": [string], "episodes": [{"name": string, "cards": [string]}]}]}`;
}

const strs = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string'))] : []);

/** The code checks. A proposal with no real quote of the user's own words, no real card, or a diagnosis word is dropped. */
export function checkChapters(x: unknown, cardIds: Set<string>, userTexts: string[], skip: Set<string>): Omit<ChapterProposal, 'id' | 'status' | 'createdAt'>[] | null {
  const o = x as { chapters?: unknown } | null;
  if (!o || !Array.isArray(o.chapters)) return null;
  const out: Omit<ChapterProposal, 'id' | 'status' | 'createdAt'>[] = [];
  const used = new Set<string>();
  let invalid = 0;   // dropped for failing a check; chapters the user already has or dismissed do not count, they are simply not offered again
  for (const c of o.chapters.slice(0, 8) as any[]) {
    const name = typeof c?.name === 'string' ? c.name.trim().slice(0, 60) : '';
    if (name && (skip.has(lc(name)) || out.some((p) => lc(p.name) === lc(name)))) continue;
    if (!name) { invalid++; continue; }
    const quote = typeof c?.quote === 'string' ? userTexts.map((t) => findQuote(t, c.quote)).find(Boolean) ?? null : null;
    if (!quote) { invalid++; continue; }
    const eps: EpisodeDraft[] = [];
    for (const e of Array.isArray(c.episodes) ? c.episodes.slice(0, 10) : []) {
      const en = typeof e?.name === 'string' ? e.name.trim().slice(0, 60) : '';
      const ids = strs(e?.cards).filter((id) => cardIds.has(id) && !used.has(id));
      if (en && ids.length && !hasDiagnosis(en)) eps.push({ name: en, cardIds: ids });
    }
    const inEps = new Set(eps.flatMap((e) => e.cardIds));
    const loose = strs(c.cards).filter((id) => cardIds.has(id) && !used.has(id) && !inEps.has(id));
    if ((!eps.length && !loose.length) || hasDiagnosis(name)) { invalid++; continue; }
    // Cards named on the chapter but in no episode go into an episode of their own, so no card is lost.
    if (loose.length) eps.push({ name: eps.length ? 'Other' : 'Ep1', cardIds: loose });
    [...inEps, ...loose].forEach((id) => used.add(id));
    out.push({ name, quote, selfClaimed: c.selfClaimed === true, episodes: eps });
  }
  // Nothing usable is an error only if the answer was bad; a list with nothing new in it is a fine answer.
  return out.length || !invalid ? out : null;
}

const runKey = 'main';
const getRun = async (vault: Vault) => (await vault.get<ChapterRun>('chapterRuns', runKey)) ?? { cardIds: [], handled: [] };

/** Due when there are about 5 kept cards, and some are new since the last run. Opening Chapters can also run it by hand. */
export async function chaptersDue(vault: Vault): Promise<boolean> {
  const cards = await vault.list<Card>('cards');
  if (cards.length < MIN_CARDS) return false;
  const seen = new Set((await getRun(vault)).cardIds);
  return cards.some((c) => !seen.has(c.id));
}

/** One AI call. Old unanswered proposals are replaced. Saved only as proposals. */
export async function proposeChapters(vault: Vault, creds: Creds): Promise<ChapterProposal[]> {
  const cards = await listCards(vault);
  if (!cards.length) throw new NeedCards();
  const run = await getRun(vault);
  const skip = new Set([...run.handled, ...(await listChapters(vault)).map((c) => lc(c.name))]);
  // The quote must be in a message of the user's that a card came from, never Void's words and never a heavy moment.
  const ids = new Set(cards.flatMap((c) => c.sources.map((s) => s.messageId)));
  const msgs = (await vault.list<Message>('messages')).filter((m) => ids.has(m.id) && m.role === 'user' && !m.flags?.heavy);
  const userTexts = msgs.map((m) => m.text);
  const drafts = await runJson(creds, buildChapterSystem(cards), [{ role: 'user', text: 'Propose my chapters.' }],
    (x) => checkChapters(x, new Set(cards.map((c) => c.id)), userTexts, skip));
  for (const old of await listChapterProposals(vault)) await vault.remove('chapterProposals', old.id);
  const now = new Date().toISOString();
  const proposals = drafts.map((d) => ({ ...d, id: rid('cp'), status: 'proposed' as const, createdAt: now }));
  for (const p of proposals) await vault.put('chapterProposals', p.id, p);
  await vault.put<ChapterRun>('chapterRuns', runKey, { ...run, cardIds: cards.map((c) => c.id) });
  changed();
  return proposals;
}

const nextOrder = (xs: { order: number }[]) => xs.reduce((m, x) => Math.max(m, x.order), -1) + 1;

/** The user's Keep. The only place a proposal becomes a chapter. They may rename it first. */
export async function keepChapterProposal(vault: Vault, p: ChapterProposal, edits?: { name?: string }): Promise<Chapter> {
  const name = edits?.name?.trim() || p.name;
  const chapter: Chapter = { id: rid('ch'), name, description: '', order: nextOrder(await listChapters(vault)), selfClaimed: p.selfClaimed, quote: p.quote, createdAt: new Date().toISOString() };
  await vault.put('chapters', chapter.id, chapter);
  for (const [i, e] of p.episodes.entries()) { const id = rid('ep'); await vault.put<Episode>('episodes', id, { id, chapterId: chapter.id, name: e.name, order: i, cardIds: e.cardIds }); }
  await markHandled(vault, p.name);
  await vault.remove('chapterProposals', p.id);
  changed();
  return chapter;
}

async function markHandled(vault: Vault, name: string): Promise<void> {
  const run = await getRun(vault);
  await vault.put<ChapterRun>('chapterRuns', runKey, { ...run, handled: [...new Set([...run.handled, lc(name)])] });
}

export async function dismissChapterProposal(vault: Vault, id: string): Promise<void> {
  const p = await vault.get<ChapterProposal>('chapterProposals', id);
  if (p) await markHandled(vault, p.name);
  await vault.remove('chapterProposals', id);
  changed();
}

// The user's own changes. No AI.
export async function createChapter(vault: Vault, name: string): Promise<Chapter> {
  const c: Chapter = { id: rid('ch'), name: name.trim(), description: '', order: nextOrder(await listChapters(vault)), createdAt: new Date().toISOString() };
  await vault.put('chapters', c.id, c); changed(); return c;
}
export async function renameChapter(vault: Vault, id: string, e: { name?: string; description?: string }): Promise<void> {
  const c = await vault.get<Chapter>('chapters', id);
  if (!c) return;
  await vault.put('chapters', id, { ...c, name: e.name?.trim() || c.name, description: e.description?.trim() ?? c.description });
  changed();
}
/** Move a chapter one place up (-1) or down (+1). */
export async function moveChapter(vault: Vault, id: string, dir: -1 | 1): Promise<void> {
  const all = await listChapters(vault);
  const i = all.findIndex((c) => c.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  for (const [n, c] of all.entries()) if (c.order !== n) await vault.put('chapters', c.id, { ...c, order: n });
  changed();
}
/** Deleting a chapter removes its episodes. The cards stay. */
export async function deleteChapter(vault: Vault, id: string): Promise<void> {
  for (const e of await listEpisodes(vault, id)) await deleteEpisode(vault, e.id);
  await vault.remove('chapters', id);
  changed();
}
/** Fold `from` into `into`: its episodes move over (after the existing ones) and `from` goes. */
export async function mergeChapters(vault: Vault, from: string, into: string): Promise<Chapter> {
  const target = await vault.get<Chapter>('chapters', into);
  if (!target || from === into) throw new Error('No such chapter');
  let n = nextOrder(await listEpisodes(vault, into));
  for (const e of await listEpisodes(vault, from)) await vault.put('episodes', e.id, { ...e, chapterId: into, order: n++ });
  await vault.remove('chapters', from);
  changed();
  return target;
}
export async function createEpisode(vault: Vault, chapterId: string, name: string): Promise<Episode> {
  const id = rid('ep');
  const e: Episode = { id, chapterId, name: name.trim(), order: nextOrder(await listEpisodes(vault, chapterId)), cardIds: [] };
  await vault.put('episodes', id, e); changed(); return e;
}
export async function renameEpisode(vault: Vault, id: string, name: string): Promise<void> {
  const e = await vault.get<Episode>('episodes', id);
  if (e && name.trim()) { await vault.put('episodes', id, { ...e, name: name.trim() }); changed(); }
}
export async function moveEpisode(vault: Vault, id: string, dir: -1 | 1): Promise<void> {
  const e = await vault.get<Episode>('episodes', id);
  if (!e) return;
  const all = await listEpisodes(vault, e.chapterId);
  const i = all.findIndex((x) => x.id === id), j = i + dir;
  if (j < 0 || j >= all.length) return;
  [all[i], all[j]] = [all[j], all[i]];
  for (const [n, x] of all.entries()) if (x.order !== n) await vault.put('episodes', x.id, { ...x, order: n });
  changed();
}
/** Deleting an episode removes the moments in it (the UI asks first). The cards stay. */
export async function deleteEpisode(vault: Vault, id: string): Promise<void> {
  for (const m of await vault.list<{ id: string; episodeId: string }>('moments')) if (m.episodeId === id) await vault.remove('moments', m.id);
  await vault.remove('episodes', id);
  changed();
}
/** Which cards an episode holds. A card moves here from any other episode, so it sits in one place only. */
export async function setEpisodeCards(vault: Vault, id: string, cardIds: string[]): Promise<void> {
  for (const e of await listEpisodes(vault)) {
    if (e.id === id) await vault.put('episodes', id, { ...e, cardIds: [...new Set(cardIds)] });
    else if (e.cardIds.some((c) => cardIds.includes(c))) await vault.put('episodes', e.id, { ...e, cardIds: e.cardIds.filter((c) => !cardIds.includes(c)) });
  }
  changed();
}
