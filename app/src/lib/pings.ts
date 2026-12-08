// Pings (F21, second half): a browser notification "I found something I wanna talk about." at a random time in the allowed hours.
// There is no server, so a ping can only come while Void is open in Chrome and unlocked (decision C52). All timing is code.
// At most one every 3 days (adjustable), each ignored ping doubles the gap, after 3 ignored in a row pings stop until the user opens the app.
import type { Vault } from './store';
import type { Settings } from './types';

export const PING_TEXT = 'I found something I wanna talk about.';
export const DEFAULT_PINGS = { on: false, startHour: 10, endHour: 21, gapDays: 3 };
export const MAX_IGNORED = 3;
const DAY = 24 * 3600 * 1000;

export interface PingState { nextAt?: string; lastShownAt?: string; pending: boolean; ignored: number; stopped: boolean }
const initial = (): PingState => ({ pending: false, ignored: 0, stopped: false });
export const pingSettings = (s: Settings) => ({ ...DEFAULT_PINGS, ...(s.pings ?? {}) });

export const pingEvents = new EventTarget();

/** A random time at least `gapDays` after `from`, inside the allowed hours of its day (or the next day's window). */
export function scheduleNext(from: Date, gapDays: number, startHour: number, endHour: number, rand: () => number): Date {
  const earliest = new Date(from.getTime() + gapDays * DAY);
  const at = (d: Date, h: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0);
  let lo = Math.max(earliest.getTime(), at(earliest, startHour).getTime());
  let hi = at(earliest, endHour).getTime();
  if (lo >= hi) { const next = new Date(earliest.getTime() + DAY); lo = at(next, startHour).getTime(); hi = at(next, endHour).getTime(); }
  return new Date(lo + Math.floor(rand() * (hi - lo)));
}

const inWindow = (d: Date, start: number, end: number) => d.getHours() + d.getMinutes() / 60 >= start && d.getHours() + d.getMinutes() / 60 < end;
const load = async (vault: Vault) => (await vault.get<PingState>('pingState', 'main')) ?? initial();
const save = (vault: Vault, s: PingState) => vault.put('pingState', 'main', s);

/**
 * Called about once a minute while Void is open and unlocked. 'fire' means show the notification now.
 * 'off' means pings are switched off or stopped after 3 ignored ones; 'wait' means not yet (or nothing real to talk about).
 */
export async function pingTick(vault: Vault, settings: Settings, now = new Date(), rand: () => number = Math.random): Promise<'fire' | 'wait' | 'off'> {
  const cfg = pingSettings(settings);
  if (!cfg.on) return 'off';
  const st = await load(vault);
  if (st.stopped) return 'off';
  if (!st.nextAt) { await save(vault, { ...st, nextAt: scheduleNext(now, cfg.gapDays, cfg.startHour, cfg.endHour, rand).toISOString() }); return 'wait'; }
  if (now.getTime() < Date.parse(st.nextAt) || !inWindow(now, cfg.startHour, cfg.endHour)) return 'wait';
  // "I found something" must be true: with no card there is nothing to talk about, so no ping.
  if ((await vault.list<unknown>('cards')).length === 0) return 'wait';
  const ignored = st.pending ? st.ignored + 1 : st.ignored;     // the last ping was never tapped
  // Each ignored ping doubles the gap: the time picked at the last ping assumed a plain gap, so hold back until the doubled one has passed.
  if (st.lastShownAt && now.getTime() < Date.parse(st.lastShownAt) + cfg.gapDays * 2 ** ignored * DAY) return 'wait';
  if (ignored >= MAX_IGNORED) { await save(vault, { ...st, ignored, stopped: true }); return 'off'; }
  await save(vault, { nextAt: scheduleNext(now, cfg.gapDays, cfg.startHour, cfg.endHour, rand).toISOString(), lastShownAt: now.toISOString(), pending: true, ignored, stopped: false });
  pingEvents.dispatchEvent(new Event('change'));
  return 'fire';
}

/** The user tapped the notification: the ignored count starts over. */
export async function pingTapped(vault: Vault): Promise<void> { await save(vault, { ...(await load(vault)), pending: false, ignored: 0, stopped: false }); }
/** The user opened the app. Opening only lifts a stop (3 ignored in a row); ignored pings otherwise still count, or a daily user would never see the back-off. */
export async function appOpened(vault: Vault): Promise<void> {
  const st = await load(vault);
  if (st.stopped || (st.pending ? st.ignored + 1 : st.ignored) >= MAX_IGNORED) await save(vault, { ...st, pending: false, ignored: 0, stopped: false });
}
export const getPingState = load;
