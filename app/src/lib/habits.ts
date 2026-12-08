// Habit tracker (F19): workout, food and water, one click each. No AI. A day with nothing logged is simply empty:
// the week view has no streaks, no counts of misses and no red.
import type { Vault } from './store';

export interface HabitDay { date: string; workout: boolean | null; workoutNote?: string; food: number | null; water: number }
export interface HabitWeekDay extends HabitDay { logged: boolean }

export const habitEvents = new EventTarget();
const changed = () => habitEvents.dispatchEvent(new Event('change'));

/** The user's local calendar day, YYYY-MM-DD. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const MAX_MEALS = 3;
const empty = (date: string): HabitDay => ({ date, workout: null, food: null, water: 0 });

export async function getDay(vault: Vault, now = new Date()): Promise<HabitDay> {
  const date = dayKey(now);
  return (await vault.get<HabitDay>('habits', date)) ?? empty(date);
}

/** Apply a change to one day. `workout: null` puts it back to not logged. */
export async function logToday(vault: Vault, now: Date, patch: Partial<Omit<HabitDay, 'date'>>): Promise<HabitDay> {
  const next = { ...(await getDay(vault, now)), ...patch };
  await vault.put('habits', next.date, next);
  changed();
  return next;
}

export const setWorkout = (vault: Vault, now: Date, did: boolean, note?: string) =>
  logToday(vault, now, { workout: did, workoutNote: did ? note?.trim().slice(0, 200) || undefined : undefined });
export const setMeals = (vault: Vault, now: Date, meals: number) => logToday(vault, now, { food: Math.min(MAX_MEALS, Math.max(0, Math.round(meals))) });
export async function addWater(vault: Vault, now: Date, delta: number): Promise<HabitDay> {
  const cur = await getDay(vault, now);
  return logToday(vault, now, { water: Math.max(0, cur.water + delta) });
}

/** The seven days ending on `end`, oldest first. */
export async function weekEnding(vault: Vault, end = new Date()): Promise<HabitWeekDay[]> {
  const out: HabitWeekDay[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i, 12);
    const day = (await vault.get<HabitDay>('habits', dayKey(d))) ?? empty(dayKey(d));
    out.push({ ...day, logged: day.workout !== null || day.food !== null || day.water > 0 });
  }
  return out;
}
