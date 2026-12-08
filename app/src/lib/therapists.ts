// "Just talk to your therapist?" (F22): the user's own therapist book, and a nudge that is allowed at most once a week.
// Code only, no AI. The book holds only therapists the user adds: there is no outside directory.
import type { Vault } from './store';
import { listBriefs, type Brief } from './brief';
import { listFeelings, LOW_FEELING } from './feeling';

export type Mode = '' | 'in person' | 'online' | 'phone';
export type TStatus = 'current' | 'past' | 'considering';
export interface Therapist { id: string; name: string; bookingLink: string; whatsapp: string; email: string; phone: string; mode: Mode; status: TStatus; dates?: string; notes?: string }
export const therapistEvents = new EventTarget();
const changed = () => therapistEvents.dispatchEvent(new Event('change'));

export async function listTherapists(vault: Vault): Promise<Therapist[]> {
  return (await vault.list<Therapist>('therapists')).sort((a, b) => Number(b.status === 'current') - Number(a.status === 'current') || a.name.localeCompare(b.name));
}
export async function saveTherapist(vault: Vault, t: Partial<Therapist> & { name: string }): Promise<Therapist> {
  const full: Therapist = { id: t.id ?? `th-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, name: t.name.trim(), bookingLink: (t.bookingLink ?? '').trim(),
    whatsapp: (t.whatsapp ?? '').trim(), email: (t.email ?? '').trim(), phone: (t.phone ?? '').trim(), mode: t.mode ?? '', status: t.status ?? 'considering', dates: (t.dates ?? '').trim(), notes: (t.notes ?? '').trim() };
  await vault.put('therapists', full.id, full); changed(); return full;
}
export async function removeTherapist(vault: Vault, id: string): Promise<void> { await vault.remove('therapists', id); changed(); }

const digits = (s: string) => s.replace(/[^\d]/g, '');
const webLink = (s: string) => { try { const u = new URL(s.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null; } catch { return null; } };

export type Route = { how: 'link'; url: string } | { how: 'whatsapp'; url: string } | { how: 'email'; url: string } | { how: 'none' };
export const requestText = (t: Pick<Therapist, 'name'>, brief?: Pick<Brief, 'version'>) =>
  `Hi ${t.name}, I'd like to book a session.${brief ? ` I've prepared a short summary of what's been going on for me (version ${brief.version}), which I'll attach.` : ''}`;

/** What "Sure, why not" opens, by what the therapist has: a booking link first, then WhatsApp, then an email draft. A phone number alone can't be opened for them. */
export function routeFor(t: Therapist, brief?: Pick<Brief, 'version'>): Route {
  const text = requestText(t, brief);
  const link = webLink(t.bookingLink);
  if (link) return { how: 'link', url: link };
  if (digits(t.whatsapp).length >= 7) return { how: 'whatsapp', url: `https://wa.me/${digits(t.whatsapp)}?text=${encodeURIComponent(text)}` };
  if (/^\S+@\S+\.\S+$/.test(t.email.trim())) return { how: 'email', url: `mailto:${encodeURIComponent(t.email.trim())}?subject=${encodeURIComponent('Booking a session')}&body=${encodeURIComponent(text)}` };
  return { how: 'none' };
}
/** Always the newest version, read when the nudge is answered, never a copy kept from earlier. */
export async function latestBrief(vault: Vault): Promise<Brief | undefined> { return (await listBriefs(vault))[0]; }

// ---- the nudge ----
export type NudgeTrigger = 'booster' | 'low-spell' | 'tap';
export interface TherapistNudge { id: string; key: string; trigger: NudgeTrigger; shownAt: string; response: null | 'sure' | 'overthink'; respondedAt?: string }
export const WEEK = 7 * 24 * 3600 * 1000;
/** A low spell: two or more low feelings (2 out of 5 or below) in the last 7 days. */
export async function lowSpell(vault: Vault, now = new Date()): Promise<boolean> {
  return (await listFeelings(vault)).filter((f) => f.rating <= LOW_FEELING && now.getTime() - Date.parse(f.when) < WEEK).length >= 2;
}
const nudges = async (vault: Vault) => (await vault.list<TherapistNudge>('therapistNudges')).sort((a, b) => b.shownAt.localeCompare(a.shownAt));

/**
 * Whether to show "Just talk to Shriya?" now. `key` names the cause (a booster, a day's low spell), so the same cause shows the same
 * prompt until it is answered. Automatic triggers: at most once a week, and not within 7 days of "No, lemme overthink this".
 * The user tapping "Book a session" is always answered.
 */
export async function therapistNudge(vault: Vault, c: { trigger: NudgeTrigger; key: string }, now = new Date()): Promise<{ kind: 'show'; event: TherapistNudge } | { kind: 'held' }> {
  const all = await nudges(vault);
  const same = all.find((e) => e.key === c.key);
  if (same) return same.response === null ? { kind: 'show', event: same } : { kind: 'held' };
  if (c.trigger !== 'tap') {
    if (all.some((e) => now.getTime() - Date.parse(e.shownAt) < WEEK)) return { kind: 'held' };
    if (all.some((e) => e.response === 'overthink' && e.respondedAt && now.getTime() - Date.parse(e.respondedAt) < WEEK)) return { kind: 'held' };
  }
  const event: TherapistNudge = { id: `tn-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, key: c.key, trigger: c.trigger, shownAt: now.toISOString(), response: null };
  await vault.put('therapistNudges', event.id, event); return { kind: 'show', event };
}
export async function answerNudge(vault: Vault, id: string, response: 'sure' | 'overthink', now = new Date()): Promise<void> {
  const e = await vault.get<TherapistNudge>('therapistNudges', id);
  if (e) await vault.put('therapistNudges', id, { ...e, response, respondedAt: now.toISOString() });
}
