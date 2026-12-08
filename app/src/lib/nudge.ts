// The 8-minute nudge (F20): when things are low, offer to send "8 mins" to the user's own safe-space person. Code only, no AI.
// It shows at most once a day and never within 3 days of "Me strong". Nothing fails silently: a missing person or number is said at once.
import type { Vault } from './store';
import type { People, Person } from './types';
import { whatsappUrl } from './people';
import { tryStep } from './coping';

export type Trigger = 'low-mood' | 'feeling' | 'tap';
export interface NudgeEvent { id: string; key: string; trigger: Trigger; shownAt: string; response: null | 'do-it' | 'me-strong' | 'no-person' | 'ignored' }
export type Offer =
  | { kind: 'show'; event: NudgeEvent; person: Person; text: string }
  | { kind: 'no-person'; text: string }
  | { kind: 'held' };

export const nudgeEvents = new EventTarget();
const changed = () => nudgeEvents.dispatchEvent(new Event('change'));
const HOUR = 3600 * 1000, QUIET_AFTER_ME_STRONG = 3 * 24 * HOUR;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export const nudgeText = (p: Pick<Person, 'name'>) => `You know you don't have to sit in this. Send 8 mins to ${p.name}.`;
export const NO_PERSON_TEXT = 'You know you don\'t have to sit in this. Add someone you trust in Settings, under Your people, and Void can help you reach them.';

/** Newest first. */
const events = async (vault: Vault) => (await vault.list<NudgeEvent & { respondedAt?: string }>('nudges')).sort((a, b) => b.shownAt.localeCompare(a.shownAt));

/**
 * Decide whether to show the nudge now. `key` names what caused it (a message, a feeling entry), so the same cause shows
 * the same pop-up until the user answers. The user tapping "I'm low" is always answered: they asked, so the limits do not apply.
 */
export async function offer8(vault: Vault, c: { trigger: Trigger; key: string }, now = new Date()): Promise<Offer> {
  const people = (await vault.get<People>('people', 'main')) ?? {};
  const all = await events(vault);
  const same = all.find((e) => e.key === c.key);
  const show = (event: NudgeEvent): Offer => people.safe ? { kind: 'show', event, person: people.safe, text: nudgeText(people.safe) } : { kind: 'no-person', text: NO_PERSON_TEXT };
  if (same) return same.response === null ? show(same) : same.response === 'no-person' ? { kind: 'no-person', text: NO_PERSON_TEXT } : { kind: 'held' };
  if (c.trigger !== 'tap') {
    if (all.some((e) => dayKey(new Date(e.shownAt)) === dayKey(now))) return { kind: 'held' };
    const strong = all.find((e) => e.response === 'me-strong' && (e as any).respondedAt);
    if (strong && now.getTime() - Date.parse((strong as any).respondedAt) < QUIET_AFTER_ME_STRONG) return { kind: 'held' };
  }
  // An older pop-up nobody answered counts as ignored.
  for (const e of all) if (e.response === null) await vault.put('nudges', e.id, { ...e, response: 'ignored' });
  const event: NudgeEvent = { id: `n-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, key: c.key, trigger: c.trigger, shownAt: now.toISOString(), response: people.safe ? null : 'no-person' };
  await vault.put('nudges', event.id, event);
  changed();
  return show(event);
}

export type DoItResult =
  | { action: 'open'; url: string; text: string }
  | { action: 'copy'; text: string; note: string };

/** Do it: WhatsApp with the message already written (the user presses Send there). With no usable number, the message is copied and the user is told. */
export async function doIt(vault: Vault, eventId: string, now = new Date()): Promise<DoItResult> {
  const e = await vault.get<NudgeEvent>('nudges', eventId);
  const p = ((await vault.get<People>('people', 'main')) ?? {}).safe;
  if (!e || !p) throw new Error('Void could not find your safe-space person. Add them in Settings, under Your people.');
  await vault.put('nudges', eventId, { ...e, response: 'do-it', respondedAt: now.toISOString() });
  // Logged with the coping steps, so "How did that go?" comes later and counts in what helps.
  await tryStep(vault, { type: 'friend', detail: p.name }, now, 'reach-out');
  changed();
  const url = whatsappUrl(p);
  return url ? { action: 'open', url, text: p.message }
    : { action: 'copy', text: p.message, note: `There is no number saved for ${p.name}, so the message is copied instead. Add their number in Settings, under Your people.` };
}

export async function meStrong(vault: Vault, eventId: string, now = new Date()): Promise<void> {
  const e = await vault.get<NudgeEvent>('nudges', eventId);
  if (e) await vault.put('nudges', eventId, { ...e, response: 'me-strong', respondedAt: now.toISOString() });
  changed();
}

/** Low mood noticed in the newest user message: detection on, not a heavy moment (heavy has its own offer), not already put away. */
export function lowMoodNoticed(msgs: { id: string; role: string; flags?: { lowMood?: boolean; heavy?: boolean } }[], detection: boolean | undefined, hushed: string | null): boolean {
  if (detection === false) return false;
  const last = [...msgs].reverse().find((m) => m.role === 'user');
  if (!last || last.flags?.heavy || !last.flags?.lowMood || hushed === last.id) return false;
  return msgs[msgs.length - 1] === last || msgs[msgs.length - 2] === last;
}
