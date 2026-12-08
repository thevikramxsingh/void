// The feeling log (F20's trigger): how the user rates the moment, 1 (low) to 5 (good), with optional words. One click.
import type { Vault } from './store';

export interface FeelingLog { id: string; when: string; rating: number; words: string }
export const feelingEvents = new EventTarget();
/** A rating this low or lower can bring up the 8-minute nudge. */
export const LOW_FEELING = 2;

export async function addFeeling(vault: Vault, rating: number, words: string, now = new Date()): Promise<{ log: FeelingLog; trigger: boolean }> {
  const r = Math.min(5, Math.max(1, Math.round(rating)));
  const log: FeelingLog = { id: `fl-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, when: now.toISOString(), rating: r, words: words.trim().slice(0, 200) };
  await vault.put('feelings', log.id, log);
  feelingEvents.dispatchEvent(new Event('change'));
  return { log, trigger: r <= LOW_FEELING };
}
export async function listFeelings(vault: Vault): Promise<FeelingLog[]> {
  return (await vault.list<FeelingLog>('feelings')).sort((a, b) => b.when.localeCompare(a.when));
}
