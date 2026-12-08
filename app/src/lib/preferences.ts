// Preferences vs what works (F25): what the user says they look for, set beside what their own records show. Code only, no AI.
// It uses real records only: sessions linked to a therapist, and the mode saved on each therapist. It never recommends a therapist.
import type { Vault } from './store';
import type { Therapist, Mode } from './therapists';
import type { SessionEntry } from './sessions';

export interface TherapyPrefs { traits: string; gender: string; mode: '' | 'in person' | 'online'; language: string; budget: string }
export const EMPTY_PREFS: TherapyPrefs = { traits: '', gender: '', mode: '', language: '', budget: '' };
export const prefEvents = new EventTarget();
export const getPrefs = async (vault: Vault): Promise<TherapyPrefs> => ({ ...EMPTY_PREFS, ...((await vault.get<TherapyPrefs>('therapyPrefs', 'main')) ?? {}) });
export async function savePrefs(vault: Vault, p: TherapyPrefs): Promise<void> {
  await vault.put('therapyPrefs', 'main', { traits: p.traits.trim(), gender: p.gender.trim(), mode: p.mode, language: p.language.trim(), budget: p.budget.trim() });
  prefEvents.dispatchEvent(new Event('change'));
}

const COUNTED = ['first', 'attended', 'skipped', 'cancelled'];
export interface Attendance { id: string; name: string; mode: Mode; attended: number; missed: number; total: number; rate: number }
/** Per therapist: sessions the user went to, and sessions skipped or cancelled. Only sessions linked to that therapist count. */
export function attendance(therapists: Therapist[], sessions: SessionEntry[]): Attendance[] {
  return therapists.map((t) => {
    const mine = sessions.filter((s) => s.therapistId === t.id && COUNTED.includes(s.kind));
    const attended = mine.filter((s) => s.kind === 'first' || s.kind === 'attended').length;
    return { id: t.id, name: t.name, mode: t.mode, attended, missed: mine.length - attended, total: mine.length, rate: mine.length ? attended / mine.length : 0 };
  }).filter((a) => a.total > 0);
}
/** "Who should I talk to?": current and considering therapists, those the user attended most regularly first (3 or more sessions logged), the rest after. Past therapists are left out. */
export function byWhatWorked(therapists: Therapist[], sessions: SessionEntry[]): Therapist[] {
  const att = new Map(attendance(therapists, sessions).map((a) => [a.id, a]));
  const score = (t: Therapist) => { const a = att.get(t.id); return a && a.total >= 3 ? a.rate : -1; };
  return therapists.filter((t) => t.status !== 'past').sort((x, y) => score(y) - score(x) || Number(y.status === 'current') - Number(x.status === 'current') || x.name.localeCompare(y.name));
}

export const MIN_THERAPISTS = 2, MIN_SESSIONS = 8;
export interface Comparison { shown: boolean; why: string; lines: string[] }
const of = (a: number, b: number) => `${a} of ${b}`;

/** Shown with at least 2 therapists or 8 sessions logged; otherwise says why not yet. Describes; never advises. */
export function compare(prefs: TherapyPrefs, therapists: Therapist[], sessions: SessionEntry[]): Comparison {
  const logged = sessions.filter((s) => COUNTED.includes(s.kind)).length;
  if (therapists.length < MIN_THERAPISTS && logged < MIN_SESSIONS) {
    return { shown: false, lines: [], why: `Not enough yet to compare. Void needs at least ${MIN_THERAPISTS} therapists in your book or ${MIN_SESSIONS} sessions logged, and you have ${therapists.length} and ${logged}. Comparing less than that would be guessing.` };
  }
  const lines: string[] = [];
  const att = attendance(therapists, sessions);
  for (const a of att) lines.push(`With ${a.name} you went to ${of(a.attended, a.total)} sessions${a.mode ? ` (${a.mode})` : ''}.`);
  const byMode = (m: string) => { const xs = att.filter((a) => a.mode === m); const attended = xs.reduce((n, a) => n + a.attended, 0), total = xs.reduce((n, a) => n + a.total, 0); return { attended, total, rate: total ? attended / total : 0 }; };
  if (prefs.mode) {
    const other = prefs.mode === 'online' ? 'in person' : 'online';
    const mine = byMode(prefs.mode), theirs = byMode(other);
    if (mine.total >= 2 && theirs.total >= 2) {
      if (theirs.rate - mine.rate >= 0.2) lines.push(`You prefer ${prefs.mode}, but you attended ${other} sessions more regularly (${of(theirs.attended, theirs.total)}, against ${of(mine.attended, mine.total)} ${prefs.mode}).`);
      else lines.push(`You prefer ${prefs.mode}, and your records agree: you attended ${of(mine.attended, mine.total)} ${prefs.mode} sessions and ${of(theirs.attended, theirs.total)} ${other}.`);
    } else lines.push(`You prefer ${prefs.mode}. Void can't compare modes yet: it needs at least 2 sessions linked to a ${prefs.mode} therapist and 2 to a ${other} one.`);
  }
  if (!att.length) lines.push('None of your sessions are linked to a therapist yet. Choose the therapist when you add a session, and this fills in.');
  if (prefs.gender || prefs.language || prefs.budget || prefs.traits) lines.push('Gender, language, budget and traits are kept as your own notes. Void only compares what your records can show.');
  return { shown: true, why: '', lines };
}
