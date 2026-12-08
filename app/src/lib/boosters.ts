// Booster sessions (F21): after time away, Void opens with something real from the user's last cards and threads, draws out what has
// changed, and at the end words 2 to 4 points it thought about, with what helped before. Two small AI calls; code picks all the facts.
import type { Vault } from './store';
import type { Message } from './types';
import { findQuote, hasDiagnosis, runJson, JobFailed, ProviderError, type Creds } from './jobs';
import { listCards, type Card } from './cards';
import { listThreads, type Thread } from './threads';
import { helpedBefore } from './coping';
import { oneQuestion } from './chat';

export const DEFAULT_AWAY_DAYS = 14;
const DAY = 24 * 3600 * 1000;

export interface Booster { id: string; topic: string; startedAt: string; cardId: string; status: 'open' | 'closed'; points?: string[] }
export interface Point { text: string; quote: string }

export const boosterEvents = new EventTarget();
const changed = () => boosterEvents.dispatchEvent(new Event('change'));
const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export class AlreadyClosed extends Error { constructor() { super('This check-in is already finished.'); } }
export class NothingYet extends Error { constructor() { super('Say a little about how things are first, and then Void can write up what it thought about.'); } }

export async function activeBooster(vault: Vault, topic: string): Promise<Booster | undefined> { return vault.get<Booster>('boosters', topic); }

/** Due when the newest message is older than `days`, there is something to remember, and no check-in has been started since. */
export async function boosterDue(vault: Vault, now = new Date(), days = DEFAULT_AWAY_DAYS): Promise<boolean> {
  const last = (await vault.list<Message>('messages')).reduce((m, x) => (x.createdAt > m ? x.createdAt : m), '');
  if (!last || now.getTime() - Date.parse(last) < days * DAY) return false;
  return (await vault.list<unknown>('cards')).length > 0;
}

/** Only the user's own words from a card (its source quotes), never the card's own title or summary, which the AI wrote. */
const userWords = (c: Card) => c.sources.map((s) => s.quote).join('\n');

/** The last few cards, and the threads between them, are what a check-in is about. Picked by code. */
async function recent(vault: Vault): Promise<{ cards: Card[]; threads: Thread[] }> {
  const cards = (await listCards(vault)).slice(0, 3);
  const ids = new Set(cards.map((c) => c.id));
  return { cards, threads: (await listThreads(vault)).filter((t) => ids.has(t.a) || ids.has(t.b)).slice(0, 4) };
}

export function buildOpenerSystem(cards: Card[], threads: Thread[], days: number): string {
  const c = cards.map((x) => `- ${x.id}: ${x.title}. ${x.summary} Said: ${x.sources.map((s) => `"${s.quote}"`).join(' ')}`).join('\n');
  const t = threads.length ? `\nLinks:\n${threads.map((x) => `- ${x.label}: ${x.reason}`).join('\n')}` : '';
  return `You are Void. The user is back after about ${days} days. Open the check-in with ONE short question about something they were dealing with, in their own words, like "Last time the Sunday calls home drained you. Still?".
Rules: pick the card that seems to matter most, quote the user's words from it exactly, ask exactly one question, treat it as history (it was ${days} days ago, not now), never diagnose or name a disorder, write in the language they used.
Cards:
${c}${t}
Answer with only this JSON object: {"opener": string, "card": string, "quote": string}`;
}

function checkOpener(x: unknown, cards: Card[]): { opener: string; cardId: string } | null {
  const o = x as { opener?: unknown; card?: unknown; quote?: unknown } | null;
  const c = cards.find((k) => k.id === o?.card);
  if (!o || !c || typeof o.opener !== 'string' || typeof o.quote !== 'string' || !findQuote(userWords(c), o.quote)) return null;
  const opener = oneQuestion(o.opener);
  return opener.endsWith('?') && !hasDiagnosis(opener) ? { opener, cardId: c.id } : null;
}

/** Starts a check-in in a new topic. If the AI cannot word it, a plain opener from the newest card is used: the user is never left with nothing. */
export async function startBooster(vault: Vault, creds: Creds, now = new Date(), days = DEFAULT_AWAY_DAYS): Promise<{ topic: string; message: Message; booster: Booster }> {
  const { cards, threads } = await recent(vault);
  if (!cards.length) throw new NothingYet();
  const away = Math.max(days, Math.round((now.getTime() - Date.parse((await vault.list<Message>('messages')).reduce((m, x) => (x.createdAt > m ? x.createdAt : m), ''))) / DAY));
  let picked: { opener: string; cardId: string };
  try { picked = await runJson(creds, buildOpenerSystem(cards, threads, away), [{ role: 'user', text: 'Open the check-in.' }], (x) => checkOpener(x, cards)); }
  catch (e) {
    if (!(e instanceof JobFailed || e instanceof ProviderError)) throw e;
    picked = { opener: `Last time we talked about "${cards[0].title}". Is it still on your mind?`, cardId: cards[0].id };
  }
  const topic = `t-${rid()}`;
  const message: Message = { id: rid(), day: dayKeyOf(now), topic, createdAt: now.toISOString(), role: 'void', text: picked.opener, source: 'typed' };
  const booster: Booster = { id: topic, topic, startedAt: now.toISOString(), cardId: picked.cardId, status: 'open' };
  await vault.put('messages', message.id, message);
  await vault.put('boosters', topic, booster);
  changed();
  return { topic, message, booster };
}
const dayKeyOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** For the chat prompt while a check-in is open. */
export const boosterContext = (m: Message | undefined) => (m ? `Void opened with: "${m.text}".` : 'Void opened this check-in.');

function buildPointsSystem(said: Message[], cards: Card[]): string {
  return `You are Void. The user came back after time away and talked. Write the 2 to 4 points you thought about: short, plain, in the user's voice-friendly words (second person, "you"), each tied to something they said.
Rules: use only what they said, never invent, never diagnose or name a disorder, no medication advice, no advice the user did not ask for. Each point needs "quote": exact words from what the user said below.
What they said today:
${said.map((m) => `- ${m.text}`).join('\n')}
Their cards:
${cards.map((c) => `- ${c.title}. ${c.summary}`).join('\n')}
Answer with only this JSON object: {"points": [{"text": string, "quote": string}]}`;
}

/** Kept only if it has a real quote from today's words or a card, and no diagnosis words. 2 to 4 are needed. */
function checkPoints(x: unknown, said: Message[], cards: Card[]): Point[] | null {
  const list = (x as { points?: unknown } | null)?.points;
  if (!Array.isArray(list)) return null;
  const texts = [...said.map((m) => m.text), ...cards.map(userWords)];
  const out: Point[] = [];
  for (const p of list.slice(0, 6)) {
    const text = typeof p?.text === 'string' ? p.text.trim() : '';
    const quote = typeof p?.quote === 'string' ? texts.map((t) => findQuote(t, p.quote)).find(Boolean) : null;
    if (text && quote && !hasDiagnosis(text)) out.push({ text, quote });
  }
  return out.length >= 2 ? out.slice(0, 4) : null;
}

/** Closing: one call words the points; code adds what helped before from the user's own rated steps. Then a new brief version is proposed. */
export async function closeBooster(vault: Vault, creds: Creds, topic: string, now = new Date()): Promise<{ points: Point[]; helped: string[]; message: Message; proposeBrief: boolean }> {
  const b = await activeBooster(vault, topic);
  if (!b) throw new Error('No such check-in');
  if (b.status === 'closed') throw new AlreadyClosed();
  // A heavy moment is never sent to a job.
  const said = (await vault.list<Message>('messages')).filter((m) => m.topic === topic && m.role === 'user' && !m.flags?.heavy).sort((a, c) => a.createdAt.localeCompare(c.createdAt));
  if (!said.length) throw new NothingYet();
  const cards = (await listCards(vault)).slice(0, 5);
  const points = await runJson(creds, buildPointsSystem(said, cards), [{ role: 'user', text: 'Write the points.' }], (x) => checkPoints(x, said, cards));
  const helped = await helpedBefore(vault);
  const text = `Here is what I thought about:\n${points.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}${helped.length ? `\n\nWhat helped before: ${helped.join('; ')}.` : ''}`;
  const message: Message = { id: rid(), day: dayKeyOf(now), topic, createdAt: now.toISOString(), role: 'void', text, source: 'typed' };
  await vault.put('messages', message.id, message);
  await vault.put('boosters', topic, { ...b, status: 'closed', points: points.map((p) => p.text) });
  changed();
  return { points, helped, message, proposeBrief: true };
}
