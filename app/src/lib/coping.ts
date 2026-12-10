// "This helped last time" (F17). Code only, no AI. Steps are things the user told Void helps, or tried and rated afterwards.
// A suggestion is always one of the user's own logged steps, picked by how they felt after, in a fixed wording.
import type { Vault } from './store';

export const STEP_TYPES = ['friend', 'walk', 'music', 'food', 'swim/gym', 'other'] as const;
export type StepType = typeof STEP_TYPES[number];
export const TYPE_LABELS: Record<StepType, string> = { friend: 'A friend', walk: 'A walk', music: 'Music', food: 'Food', 'swim/gym': 'Swimming or the gym', other: 'Something else' };

/** `usedAt` is empty for something the user only said helps. `feltAfter` is 1 to 5, set when they answer "How do you feel now?". */
export interface CopingStep {
  id: string; type: StepType; detail: string; createdAt: string;
  usedAt?: string; followUpAt?: string; feltAfter?: number; note?: string;
  /** 'reach-out': sending 8 minutes to a person (F20). Asked as "How did that go?". */
  kind?: 'reach-out';
}
export interface StepInput { type: StepType; detail: string }
export interface Suggestion { step: CopingStep; text: string }

/** When this page was opened. "When the user returns" means a step tried before this, so it must not be the time a screen mounted. */
export const APP_OPENED = new Date();

export const copingEvents = new EventTarget();
const changed = () => copingEvents.dispatchEvent(new Event('change'));
const rid = () => `cs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const FOLLOW_UP_MS = 30 * 60 * 1000;
/** A step is "bad" when the user's latest rating for it is this or lower. */
export const DIDNT_HELP = 2;

export async function listSteps(vault: Vault): Promise<CopingStep[]> {
  return (await vault.list<CopingStep>('coping')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

const keyOf = (s: StepInput) => `${s.type}|${s.detail.trim().toLowerCase()}`;
const clean = (s: StepInput): StepInput => ({ type: STEP_TYPES.includes(s.type) ? s.type : 'other', detail: s.detail.trim().slice(0, 80) });

/** The user's answer to "What usually helps you?". */
export async function addToldStep(vault: Vault, s: StepInput, now = new Date()): Promise<CopingStep> {
  const step: CopingStep = { id: rid(), ...clean(s), createdAt: now.toISOString() };
  await vault.put('coping', step.id, step); changed(); return step;
}

/** The user is trying a step now. They will be asked how they feel after 30 minutes, or when they come back. */
export async function tryStep(vault: Vault, s: StepInput, now = new Date(), kind?: CopingStep['kind']): Promise<CopingStep> {
  const step: CopingStep = { id: rid(), ...clean(s), createdAt: now.toISOString(), usedAt: now.toISOString(), followUpAt: new Date(now.getTime() + FOLLOW_UP_MS).toISOString(), ...(kind ? { kind } : {}) };
  await vault.put('coping', step.id, step); changed(); return step;
}

export async function rateStep(vault: Vault, id: string, rating: number, note: string): Promise<CopingStep> {
  const s = await vault.get<CopingStep>('coping', id);
  if (!s) throw new Error('No such step');
  const next = { ...s, feltAfter: Math.min(5, Math.max(1, Math.round(rating))), note: note.trim().slice(0, 300) || undefined };
  await vault.put('coping', id, next); changed(); return next;
}

/** Steps tried and not yet answered: due 30 minutes after, or if the app was opened (`since`) after they were tried. */
export async function followUpsDue(vault: Vault, now = new Date(), since = now): Promise<CopingStep[]> {
  return (await listSteps(vault)).filter((s) => s.usedAt && s.feltAfter === undefined
    && (now.getTime() >= Date.parse(s.followUpAt ?? s.usedAt) || Date.parse(s.usedAt) < since.getTime()));
}

const label = (s: StepInput): string => {
  const d = s.detail.trim();
  switch (s.type) {
    case 'walk': return d ? `A walk (${d})` : 'A walk';
    case 'friend': return d ? `Talking to ${d}` : 'Talking to a friend';
    case 'music': return d ? `Listening to ${d}` : 'Music';
    case 'swim/gym': return d || 'Swimming or the gym';
    default: return d || (s.type === 'food' ? 'Food' : 'That');
  }
};
const feltWord = (r: number) => (r >= 4 ? 'lighter' : r === 3 ? 'a little better' : 'no better');
const hourWord = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'am' : 'pm'}`;
const lowerFirst = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

/** The user's own steps, grouped and ranked by how they felt after (the average of their ratings). A step whose latest rating
 *  was "didn't help" is left out; a step they only said helps counts as a mild 3.5 until they try it. */
async function rankedSteps(vault: Vault) {
  const groups = new Map<string, CopingStep[]>();
  for (const s of await listSteps(vault)) (groups.get(keyOf(s)) ?? groups.set(keyOf(s), []).get(keyOf(s))!).push(s);
  return [...groups.values()].map((steps) => {
    const rated = steps.filter((s) => s.feltAfter !== undefined);
    const last = rated.at(-1);
    return { steps, rated, last, score: rated.length ? rated.reduce((a, s) => a + s.feltAfter!, 0) / rated.length : 3.5 };
  }).filter((g) => !g.last || g.last.feltAfter! > DIDNT_HELP)
    .sort((a, b) => b.score - a.score || a.steps.at(-1)!.createdAt.localeCompare(b.steps.at(-1)!.createdAt));
}

/** Things that worked for the user before, in words: only steps they tried and rated well (an average of 4 or more). Code, no AI. */
export async function helpedBefore(vault: Vault, n = 2): Promise<string[]> {
  return (await rankedSteps(vault)).filter((g) => g.rated.length && g.score >= 4).slice(0, n)
    .map((g) => `${label(g.rated[g.rated.length - 1])} (you felt lighter after)`);
}

/** One thing from the user's own steps, in a fixed wording. */
export async function suggestStep(vault: Vault, now = new Date()): Promise<Suggestion | null> {
  const ranked = await rankedSteps(vault);
  const top = ranked[0];
  if (!top) return null;
  // Show the wording of the step as the user logged it (the best-rated try, else the latest).
  const best = [...top.rated].sort((a, b) => b.feltAfter! - a.feltAfter!)[0] ?? top.steps.at(-1)!;
  if (!best.feltAfter) return { step: best, text: `You said ${lowerFirst(label(best))} usually helps.` };
  const near = best.usedAt && Math.abs(new Date(best.usedAt).getHours() - now.getHours()) <= 1;
  const when = near && best.type !== 'friend' ? ` at ${hourWord(new Date(best.usedAt!).getHours())}` : '';
  return { step: best, text: `${label(best)}${when} helped last time. You felt ${feltWord(best.feltAfter)} after.` };
}

/** Show the calm card in Talk by itself? Only when detection is on, the newest message is the user's, noticed as overthinking,
 *  not a heavy moment (heavy takes over, no suggestions), and not already put away by the user. The card comes up once per
 *  topic: `shownFor` is the message that brought it up, and a later message in the same topic does not bring it up again
 *  (a model that flags many messages would otherwise repeat the same suggestion in every reply). The user's own tap still works. */
export function spiralNoticed(msgs: { id: string; role: string; flags?: { overthinking?: boolean; heavy?: boolean } }[], detection: boolean | undefined, hushed: string | null, shownFor: string | null = null): boolean {
  if (detection === false) return false;
  const last = [...msgs].reverse().find((m) => m.role === 'user');
  if (!last || last.flags?.heavy || !last.flags?.overthinking || hushed === last.id) return false;
  if (shownFor !== null && shownFor !== last.id) return false;
  // Only while it is the latest thing said: if the user wrote again, that newer message decides.
  return msgs[msgs.length - 1] === last || msgs[msgs.length - 2] === last;
}
