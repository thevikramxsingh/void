// Session tracker and trends (F23): the user's own timeline of therapy (first session, attended, skipped, cancelled, breaks, rejoining),
// the why-questions at a skip, a break and a rejoin, and a plain-words trends view. Code only, no AI: it describes patterns, never diagnoses.
import type { Vault } from './store';
import { tokens } from './memory';

export type Kind = 'first' | 'attended' | 'skipped' | 'cancelled' | 'break' | 'rejoined';
export const KINDS: Kind[] = ['first', 'attended', 'skipped', 'cancelled', 'break', 'rejoined'];
export const KIND_LABEL: Record<Kind, string> = { first: 'First session', attended: 'Attended', skipped: 'Skipped', cancelled: 'Cancelled', break: 'Started a break', rejoined: 'Rejoined' };
export interface SessionEntry { id: string; kind: Kind; when: string; why: string; helped: string; therapistId?: string }   // when: 'YYYY-MM-DD', or 'YYYY-MM' when only the month is known
export const sessionEvents = new EventTarget();
const changed = () => sessionEvents.dispatchEvent(new Event('change'));

/** The story's why-questions. Only a skip, a break and a rejoin ask them. */
export const QUESTIONS: Partial<Record<Kind, { why: string; helped?: string }>> = {
  skipped: { why: 'Why did you skip?', helped: 'What helped after?' },
  break: { why: 'Why did it pause?' },
  rejoined: { why: 'What made you rejoin?' },
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "2024-03-14", "2024-03", "March 2024" or "around March 2024" (dates may be approximate). Anything else is null, so the form can say so. */
export function parseWhen(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/^(around|about|approx\.?|circa|~)\s+/, '');
  let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(t);
  let y: number, mo: number, d: number | undefined;
  if (m) { y = +m[1]; mo = +m[2]; d = m[3] ? +m[3] : undefined; }
  else if ((m = /^([a-z]{3})[a-z]*\.?,?\s+(\d{4})$/.exec(t)) && MONTHS.includes(m[1])) { y = +m[2]; mo = MONTHS.indexOf(m[1]) + 1; }
  else return null;
  if (mo < 1 || mo > 12 || y < 1950 || y > 2100) return null;
  if (d !== undefined) { const dt = new Date(y, mo - 1, d); if (dt.getMonth() !== mo - 1 || d < 1) return null; return `${y}-${pad(mo)}-${pad(d)}`; }
  return `${y}-${pad(mo)}`;
}
const approx = (w: string) => w.length === 7;
/** A month-only date counts as the middle of that month. */
const at = (w: string) => { const [y, m, d] = w.split('-').map(Number); return new Date(y, m - 1, d ?? 15); };
export function formatWhen(w: string): string {
  const [y, m, d] = w.split('-').map(Number);
  return d ? `${d} ${MONTH_NAME[m - 1].slice(0, 3)} ${y}` : `around ${MONTH_NAME[m - 1].slice(0, 3)} ${y}`;
}

export async function listSessions(vault: Vault): Promise<SessionEntry[]> {
  return (await vault.list<SessionEntry>('sessions')).sort((a, b) => at(a.when).getTime() - at(b.when).getTime() || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
}
export class BadDate extends Error { constructor() { super('Type the date as 2024-03-14, or just the month: 2024-03 or March 2024.'); } }
export async function saveSession(vault: Vault, s: { id?: string; kind: Kind; when: string; why?: string; helped?: string; therapistId?: string }): Promise<SessionEntry> {
  const when = parseWhen(s.when); if (!when) throw new BadDate();
  const q = QUESTIONS[s.kind];
  const e: SessionEntry = { id: s.id ?? `se-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, kind: s.kind, when, why: q ? (s.why ?? '').trim() : '', helped: q?.helped ? (s.helped ?? '').trim() : '', ...(s.therapistId && ['first', 'attended', 'skipped', 'cancelled'].includes(s.kind) ? { therapistId: s.therapistId } : {}) };
  await vault.put('sessions', e.id, e); changed(); return e;
}
export async function removeSession(vault: Vault, id: string): Promise<void> { await vault.remove('sessions', id); changed(); }

const DAY = 864e5;
/** How long between two entries, in words; nothing for a gap under 3 weeks. */
export function gapWords(a: SessionEntry, b: SessionEntry): string {
  const days = Math.round((at(b.when).getTime() - at(a.when).getTime()) / DAY);
  if (days < 21) return '';
  const about = approx(a.when) || approx(b.when) ? 'about ' : '';
  if (days < 60) return `${about}${Math.round(days / 7)} weeks later`;
  const months = Math.round(days / 30.4);
  return months >= 12 && months % 12 === 0 ? `${about}${months / 12} ${months === 12 ? 'year' : 'years'} later` : `${about}${months} months later`;
}

const HAPPENED: Kind[] = ['first', 'attended', 'rejoined'];
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const mostMonths = (es: SessionEntry[]) => {
  const c = new Map<number, number>(); es.forEach((e) => { const m = at(e.when).getMonth(); c.set(m, (c.get(m) ?? 0) + 1); });
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
};

/** Plain sentences about patterns. They describe what the user logged and use their own words; they never explain or label them. */
export function trends(entries: SessionEntry[]): string[] {
  const es = [...entries].sort((a, b) => at(a.when).getTime() - at(b.when).getTime());
  const out: string[] = [];
  const held = es.filter((e) => HAPPENED.includes(e.kind));
  if (held.length) out.push(`You have logged ${plural(held.length, 'session')} that happened, the first ${formatWhen(held[0].when)}.`);
  const gaps = held.slice(1).map((e, i) => ({ days: Math.round((at(e.when).getTime() - at(held[i].when).getTime()) / DAY), from: held[i], to: e }));
  if (gaps.length) {
    const avg = Math.round(gaps.reduce((s, g) => s + g.days, 0) / gaps.length / 7);
    const long = [...gaps].sort((a, b) => b.days - a.days)[0];
    out.push(`Usually about ${plural(Math.max(1, avg), 'week')} between sessions. The longest gap was ${gapWords(long.from, long.to).replace(' later', '') || `${long.days} days`}, from ${formatWhen(long.from.when)} to ${formatWhen(long.to.when)}.`);
  }
  const skips = es.filter((e) => e.kind === 'skipped');
  if (skips.length) {
    const [m, k] = mostMonths(skips)[0];
    out.push(`You skipped ${plural(skips.length, 'session')}${k >= 2 ? `, ${k} of them in ${MONTH_NAME[m]}` : ''}.`);
  }
  const breaks = es.filter((e) => e.kind === 'break');
  if (breaks.length) {
    const [m, k] = mostMonths(breaks)[0];
    out.push(`You have had ${plural(breaks.length, 'break')}${k >= 2 ? `, ${k} of them starting in ${MONTH_NAME[m]}` : `, ${breaks.length === 1 ? 'starting' : 'the first starting'} in ${MONTH_NAME[at(breaks[0].when).getMonth()]} ${at(breaks[0].when).getFullYear()}`}.`);
    for (const b of breaks) {
      const back = es.find((e) => e.kind === 'rejoined' && at(e.when) > at(b.when));
      if (back) out.push(`The break from ${formatWhen(b.when)} lasted ${gapWords(b, back).replace(' later', '') || 'under 3 weeks'} until you rejoined.`);
    }
  }
  const words = new Map<string, number>();
  for (const e of es.filter((x) => x.kind === 'skipped' || x.kind === 'break')) for (const w of new Set(tokens(e.why))) words.set(w, (words.get(w) ?? 0) + 1);
  const again = [...words.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4);
  if (again.length) out.push(`Words you used more than once about skips and breaks: ${again.map(([w, n]) => `${w} (${n})`).join(', ')}.`);
  return out;
}
