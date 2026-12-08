// Wins (F18): things the user got through. The user adds them, or confirms ones Void spots in chat (with the user's own quote).
// When the user is overwhelmed, one past win shows on a calm card. Which one is code: never a repeat within 7 days
// unless there are fewer than 3 wins. No AI picks or words it.
import type { Vault } from './store';

export interface Win { id: string; text: string; date: string; source: 'user' | 'chat'; quote?: string; shown: string[] }
export interface WinProposal { id: string; text: string; messageId: string; quote: string; topic: string; createdAt: string }

export const winEvents = new EventTarget();
const changed = () => winEvents.dispatchEvent(new Event('change'));
const rid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const DAY = 24 * 3600 * 1000;
export const NO_REPEAT_DAYS = 7;
export const MIN_FOR_NO_REPEAT = 3;

export async function listWins(vault: Vault): Promise<Win[]> { return (await vault.list<Win>('wins')).sort((a, b) => b.date.localeCompare(a.date)); }
export async function listWinProposals(vault: Vault): Promise<WinProposal[]> {
  return (await vault.list<WinProposal>('winProposals')).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function addWin(vault: Vault, text: string, now = new Date()): Promise<Win | null> {
  const t = text.trim().slice(0, 200);
  if (!t) return null;
  const w: Win = { id: rid('w'), text: t, date: now.toISOString(), source: 'user', shown: [] };
  await vault.put('wins', w.id, w); changed(); return w;
}

/** Saved by the card job (see cards.ts). Not a win until the user keeps it. A win the user already dismissed is not proposed again. */
export async function saveWinProposals(vault: Vault, drafts: { text: string; messageId: string; quote: string }[], topic: string): Promise<void> {
  const known = new Set([...(await listWins(vault)), ...(await listWinProposals(vault))].map((w) => w.text.toLowerCase()));
  const dismissed = new Set((await vault.list<{ id: string }>('winsDismissed')).map((d) => d.id));
  for (const d of drafts) {
    const key = d.text.toLowerCase();
    if (known.has(key) || dismissed.has(key)) continue;
    known.add(key);
    const p: WinProposal = { id: rid('wp'), ...d, topic, createdAt: new Date().toISOString() };
    await vault.put('winProposals', p.id, p);
  }
  changed();
}

export async function keepWin(vault: Vault, p: WinProposal, text?: string, now = new Date()): Promise<Win> {
  const w: Win = { id: rid('w'), text: (text ?? p.text).trim() || p.text, date: now.toISOString(), source: 'chat', quote: p.quote, shown: [] };
  await vault.put('wins', w.id, w);
  await vault.remove('winProposals', p.id);
  changed(); return w;
}
export async function dismissWin(vault: Vault, id: string): Promise<void> {
  const p = await vault.get<WinProposal>('winProposals', id);
  if (p) await vault.put('winsDismissed', p.text.toLowerCase(), { id: p.text.toLowerCase() });
  await vault.remove('winProposals', id);
  changed();
}
export async function removeWin(vault: Vault, id: string): Promise<void> { await vault.remove('wins', id); changed(); }

export const flashText = (w: Pick<Win, 'text' | 'date'>): string => {
  const d = new Date(w.date);
  return `Remember ${d.getDate()} ${d.toLocaleString('en-GB', { month: 'short' })}: ${w.text.replace(/[.\s]+$/, '')}.`;
};

/** One win to show now, and it is recorded as shown. Wins not shown for 7 days, least recently shown first (never shown comes first).
 *  With fewer than 3 wins, repeats are allowed. Null if nothing may be shown. */
export async function pickWin(vault: Vault, now = new Date()): Promise<Win | null> {
  const all = await vault.list<Win>('wins');
  if (!all.length) return null;
  const last = (w: Win) => (w.shown.length ? Date.parse(w.shown[w.shown.length - 1]) : -Infinity);
  const ok = all.length < MIN_FOR_NO_REPEAT ? all : all.filter((w) => now.getTime() - last(w) >= NO_REPEAT_DAYS * DAY);
  const pick = ok.sort((a, b) => last(a) - last(b) || a.date.localeCompare(b.date))[0];
  if (!pick) return null;
  const next = { ...pick, shown: [...pick.shown, now.toISOString()] };
  await vault.put('wins', pick.id, next); changed();
  return next;
}

/** The win for one message. Opening the screen again shows the same one instead of using up another. */
export async function flashFor(vault: Vault, messageId: string, now = new Date()): Promise<Win | null> {
  const seen = await vault.get<{ id: string; winId: string }>('winFlashes', messageId);
  if (seen) { const w = await vault.get<Win>('wins', seen.winId); if (w) return w; }
  const w = await pickWin(vault, now);
  if (w) await vault.put('winFlashes', messageId, { id: messageId, winId: w.id });
  return w;
}
