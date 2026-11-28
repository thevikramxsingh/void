// The brief (F11): a STAR summary a new therapist can read in five minutes. One AI call drafts it, code checks
// that every line is backed by a real quote from a kept card and uses no diagnosis words. Each version stands alone.
// A section the user has edited is fixed text: regenerating never rewrites it ("keep my edits").
import type { Vault } from './store';
import { findQuote, hasDiagnosis, runJson, type Creds } from './jobs';
import { listCards, type Card } from './cards';
import { listThreads, type Thread } from './threads';

export const SECTIONS = ['overview', 'help', 'situation', 'task', 'action', 'result'] as const;
export type SectionKey = typeof SECTIONS[number];
export const SECTION_TITLES: Record<SectionKey, string> = {
  overview: 'Overview', help: "What I'd like help with", situation: 'Situation', task: 'Task', action: 'Action', result: 'Result',
};

/** One line of the brief. `quote` is the user's own words from card `cardId`, or empty on a line the user wrote. */
export interface BriefItem { id: string; text: string; cardId?: string; quote?: string; byUser?: boolean }
export interface BriefSection { items: BriefItem[]; edited: boolean }
export interface Brief {
  id: string; version: number; createdAt: string;
  sections: Record<SectionKey, BriefSection>;
  /** Cards the brief was written from, so the user can see what it drew on. */
  fromCards: string[];
}

export const briefEvents = new EventTarget();
const changed = () => briefEvents.dispatchEvent(new Event('change'));
const rid = () => `i-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export async function listBriefs(vault: Vault): Promise<Brief[]> {
  return (await vault.list<Brief>('briefs')).sort((a, b) => b.version - a.version);
}

const cardText = (c: Card) => [c.title, c.summary, ...c.points, ...c.sources.map((s) => s.quote)].join('\n');

export function buildBriefSystem(cards: Card[], threads: Thread[]): string {
  const cardLines = cards.map((c) => `- ${c.id}: ${c.title}. ${c.summary}${c.points.length ? ' Points: ' + c.points.join('; ') : ''}${c.sources.length ? ' Said: ' + c.sources.map((s) => `"${s.quote}"`).join(' ') : ''}`).join('\n');
  const threadLines = threads.length ? `\nLinks between cards:\n${threads.map((t) => `- ${t.label}: ${t.reason}`).join('\n')}` : '';
  return `You are Void's brief writer. You write the user's brief for a therapist who has never met them, in the user's voice ("I").
A stranger must be able to read it in under 5 minutes and learn the main issues, the history and what the user wants.
Rules:
1. Use only what the cards say. Never invent a fact, a date, a person or a feeling.
2. Every line needs "card" (the id of the card it comes from) and "quote": words copied exactly from that card's text or its "Said" quotes.
3. Never diagnose, name a disorder, or give medication advice. Use the user's own words for feelings.
4. Neutral and plain. No advice, no praise, no guessing about causes.
5. Sections: "overview" (one short paragraph, one line), "help" (what the user would like help with, 1 to 4 lines, only from what the user said they want or struggle with), then STAR: "situation" (what is going on in the user's life), "task" (what the user is trying to do or is up against), "action" (what the user has tried or done, in their words), "result" (what happened, how it ended up or where it stands now). A section may be empty if the cards say nothing for it.
6. Write in the language the user used, including Hinglish.
Cards:
${cardLines}${threadLines}
Answer with only this JSON object: {"overview": [{"text": string, "card": string, "quote": string}], "help": [...], "situation": [...], "task": [...], "action": [...], "result": [...]}`;
}

/** The code checks. A line without a real card, a real quote, or with diagnosis words is dropped. Null if nothing is left. */
export function checkBrief(x: unknown, cards: Card[]): Record<SectionKey, BriefItem[]> | null {
  const o = x as Record<string, unknown> | null;
  if (!o || typeof o !== 'object') return null;
  const byId = new Map(cards.map((c) => [c.id, c]));
  const out = {} as Record<SectionKey, BriefItem[]>;
  let total = 0;
  for (const k of SECTIONS) {
    out[k] = [];
    const list = o[k];
    if (!Array.isArray(list)) continue;
    for (const it of list.slice(0, 8)) {
      const text = typeof it?.text === 'string' ? it.text.trim() : '';
      const card = typeof it?.card === 'string' ? byId.get(it.card) : undefined;
      const quote = card && typeof it?.quote === 'string' ? findQuote(cardText(card), it.quote) : null;
      if (!text || !card || !quote || hasDiagnosis(text)) continue;
      out[k].push({ id: rid(), text, cardId: card.id, quote });
      total++;
    }
  }
  return total ? out : null;
}

export class NothingToWrite extends Error { constructor() { super('Void needs a few cards first. Talk a little, and cards will appear.'); } }

/** Writes a new version. Sections the user edited in the latest version are carried over untouched. */
export async function generateBrief(vault: Vault, creds: Creds): Promise<Brief> {
  const cards = await listCards(vault);
  if (!cards.length) throw new NothingToWrite();
  const threads = await listThreads(vault);
  const prev = (await listBriefs(vault))[0];
  const drafted = await runJson(creds, buildBriefSystem(cards, threads), [{ role: 'user', text: 'Write my brief.' }], (x) => checkBrief(x, cards));
  const sections = {} as Record<SectionKey, BriefSection>;
  for (const k of SECTIONS) {
    sections[k] = prev?.sections[k].edited ? { items: prev.sections[k].items.map((i) => ({ ...i })), edited: true } : { items: drafted[k], edited: false };
  }
  const brief: Brief = { id: `b-${Date.now().toString(36)}`, version: (prev?.version ?? 0) + 1, createdAt: new Date().toISOString(), sections, fromCards: cards.map((c) => c.id) };
  await vault.put('briefs', brief.id, brief);
  changed();
  return brief;
}

/** The user's own changes to the latest version: edit a line, remove one, or add one. The section is then theirs. */
export async function editBrief(vault: Vault, b: Brief, key: SectionKey, fn: (items: BriefItem[]) => BriefItem[]): Promise<Brief> {
  const next: Brief = { ...b, sections: { ...b.sections, [key]: { items: fn(b.sections[key].items), edited: true } } };
  await vault.put('briefs', next.id, next);
  changed();
  return next;
}

export const editLine = (b: Brief, key: SectionKey, id: string, text: string, vault: Vault) =>
  editBrief(vault, b, key, (xs) => xs.map((i) => (i.id === id ? { ...i, text: text.trim(), byUser: true } : i)).filter((i) => i.text));
export const removeLine = (b: Brief, key: SectionKey, id: string, vault: Vault) => editBrief(vault, b, key, (xs) => xs.filter((i) => i.id !== id));
export const addLine = (b: Brief, key: SectionKey, text: string, vault: Vault) =>
  editBrief(vault, b, key, (xs) => (text.trim() ? [...xs, { id: rid(), text: text.trim(), byUser: true }] : xs));

/** Compare two versions by their lines. Pure code, no AI. */
export function compareBriefs(older: Brief, newer: Brief): Record<SectionKey, { added: string[]; gone: string[] }> {
  const out = {} as Record<SectionKey, { added: string[]; gone: string[] }>;
  for (const k of SECTIONS) {
    const a = older.sections[k].items.map((i) => i.text), b = newer.sections[k].items.map((i) => i.text);
    out[k] = { added: b.filter((t) => !a.includes(t)), gone: a.filter((t) => !b.includes(t)) };
  }
  return out;
}
