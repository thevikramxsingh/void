// What Void did by itself (cards and threads are made automatically), so the user can see it and Undo it.
// A leaf module: it only touches the vault, so cards.ts and threads.ts can both log here.
import type { Vault } from './store';
import type { Card } from './cards';

export type ActivityKind = 'card-new' | 'card-update' | 'thread-new';
export interface Activity {
  id: string; kind: ActivityKind; text: string; createdAt: string;
  cardId?: string;                 // card-new, card-update
  before?: Card;                   // card-update: the card as it was, so Undo can put it back
  threadId?: string; pair?: [string, string]; // thread-new
}

/** Shown for this long. After that the change simply stays, like anything the user made. */
export const RECENT_MS = 3 * 24 * 60 * 60 * 1000;

export const activityEvents = new EventTarget();
const changed = () => activityEvents.dispatchEvent(new Event('change'));
const rid = () => `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export async function logActivity(vault: Vault, a: Omit<Activity, 'id' | 'createdAt'>): Promise<Activity> {
  const full: Activity = { ...a, id: rid(), createdAt: new Date().toISOString() };
  await vault.put('activity', full.id, full);
  changed();
  return full;
}

export async function listActivity(vault: Vault, now = Date.now()): Promise<Activity[]> {
  return (await vault.list<Activity>('activity'))
    .filter((a) => now - Date.parse(a.createdAt) < RECENT_MS)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Hide an entry without undoing it ("fine, keep it"). */
export async function forgetActivity(vault: Vault, id: string): Promise<void> {
  await vault.remove('activity', id);
  changed();
}
