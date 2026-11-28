import type { People, Person } from './types';
import type { Vault } from './store';
import type { Card } from './cards';

/** A WhatsApp link with the message already written. The user presses Send there (browsers can't send for them). */
export function whatsappUrl(p: Person): string | null {
  const digits = p.contact.replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(p.message)}`;
}
export const DEFAULT_SAFE_MESSAGE = "Hey, got 8 minutes to talk? Nothing serious, just need a chat.";
export const DEFAULT_THERAPIST_MESSAGE = "Hi, I've been having a hard time and would like to talk. Do you have a slot soon?";

/** People change. After this long the user is asked, calmly and outside a heavy moment, "Is X still your person?" */
export const CONFIRM_DAYS = 90;
/** A person named in a card from this recent is left out of a heavy-moment offer: the user brought them up as part of a problem. */
export const PAIN_DAYS = 60;
const DAY = 864e5;

export const needsCheck = (p: Person | undefined, now = Date.now()) => !!p && (!p.confirmedAt || now - Date.parse(p.confirmedAt) > CONFIRM_DAYS * DAY);

const nameIn = (name: string, text: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(text);

/**
 * Who a heavy-moment offer may name. Cards are what the user brought up as issues, so a person named in a recent card is
 * held back: better to offer fewer people than one the user has just described as a source of pain. The therapist and
 * the safe-space person are judged the same way. `held` lists who was left out.
 */
export async function offerable(vault: Vault, people: People, now = Date.now()): Promise<{ safe?: Person; therapist?: Person; held: string[] }> {
  const recent = (await vault.list<Card>('cards')).filter((c) => now - Date.parse(c.updatedAt) < PAIN_DAYS * DAY)
    .map((c) => [c.title, c.summary, ...c.points, ...c.tags.people, ...(c.who ?? []).map((w) => w.name)].join('\n'));
  const painful = (p?: Person) => !!p && !!p.name.trim() && recent.some((t) => nameIn(p.name, t));
  const held: string[] = [];
  const keep = (p?: Person) => { if (painful(p)) { held.push(p!.name); return undefined; } return p; };
  return { safe: keep(people.safe), therapist: keep(people.therapist), held };
}

/** The "still your person?" question is calm-time only: never with a heavy message from the last day on the screen. */
export const DAY_MS = DAY;
export function askStillYourPerson(people: People, messages: { createdAt: string; flags?: { heavy?: boolean } }[], now = Date.now()): boolean {
  if (!needsCheck(people.safe, now)) return false;
  return !messages.some((m) => m.flags?.heavy && now - Date.parse(m.createdAt) < DAY);
}
