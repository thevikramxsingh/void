import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import type { Settings } from './types';
import { appOpened, pingTapped, pingTick, scheduleNext, PING_TEXT } from './pings';

beforeEach(async () => { await wipeDatabase(); });

const S = (pings: Settings['pings'] = { on: true }): Settings => ({ provider: 'gemini', apiKey: 'AIza-test', lockMinutes: 10, backupReminder: false, pings });
const T = (day: number, h = 12, m = 0) => new Date(2026, 9, day, h, m);
const mid = () => 0.5;
async function withCard(vault: Vault) {
  await vault.put('cards', 'c1', { id: 'c1', title: 'Sunday calls home', summary: 'x', points: [], sources: [], tags: { people: [], feelings: [], places: [] }, createdAt: T(1).toISOString(), updatedAt: T(1).toISOString() });
}

describe('pings (F21, second half)', () => {
  it('the notification says what the PRD says', () => { expect(PING_TEXT).toBe('I found something I wanna talk about.'); });

  it('picks a random time between 10 am and 9 pm, at least 3 days away, at any random draw', () => {
    for (const r of [0, 0.25, 0.5, 0.99]) for (const from of [T(1, 2), T(1, 12), T(1, 21, 30), T(1, 23, 59)]) {
      const t = scheduleNext(from, 3, 10, 21, () => r);
      expect(t.getTime()).toBeGreaterThanOrEqual(from.getTime() + 3 * 864e5 - 1);
      expect(t.getHours()).toBeGreaterThanOrEqual(10); expect(t.getHours() + t.getMinutes() / 60).toBeLessThan(21);
    }
  });

  it('is quiet when switched off, when there is nothing real to talk about, and before the time it picked', async () => {
    const vault = await createVault('correct horse battery');
    expect(await pingTick(vault, S({ on: false }), T(1), mid)).toBe('off');
    expect(await pingTick(vault, S(), T(1), mid)).toBe('wait');                       // switched on: a time is picked
    expect(await pingTick(vault, S(), T(20, 12), mid)).toBe('wait');                  // long after, but no card: no real topic, no ping
    await withCard(vault);
    expect(await pingTick(vault, S(), T(20, 12), mid)).toBe('fire');                  // a topic exists now
  });

  it('never fires outside the allowed hours, and one ping is at least 3 days after the last', async () => {
    const vault = await createVault('correct horse battery'); await withCard(vault);
    await pingTick(vault, S(), T(1, 12), mid);                                        // picks a time on day 4 or 5
    expect(await pingTick(vault, S(), T(10, 3), mid)).toBe('wait');                   // due, but 3 am
    expect(await pingTick(vault, S(), T(10, 22), mid)).toBe('wait');                  // due, but 10 pm
    expect(await pingTick(vault, S(), T(10, 12), mid)).toBe('fire');
    await pingTapped(vault);
    expect(await pingTick(vault, S(), T(11, 12), mid)).toBe('wait');                  // the next day
    expect(await pingTick(vault, S(), T(12, 12), mid)).toBe('wait');
    expect(await pingTick(vault, S(), T(14, 12), mid)).toBe('fire');                  // 3+ days on
  });

  it('each ignored ping doubles the gap, and after 3 ignored in a row pings stop until the user opens the app', async () => {
    const vault = await createVault('correct horse battery'); await withCard(vault);
    await pingTick(vault, S(), T(1, 12), mid);
    expect(await pingTick(vault, S(), T(5, 12), mid)).toBe('fire');                   // ping 1, never tapped
    expect(await pingTick(vault, S(), T(8, 12), mid)).toBe('wait');                   // 3 days is no longer enough: the gap is 6 days after an ignored ping
    expect(await pingTick(vault, S(), T(12, 12), mid)).toBe('fire');                  // ping 2 (ping 1 counts as ignored)
    await appOpened(vault);                                                            // opening the app does not forgive ignored pings
    expect(await pingTick(vault, S(), T(20, 12), mid)).toBe('wait');                  // 12 days now
    expect(await pingTick(vault, S(), T(25, 12), mid)).toBe('fire');                  // ping 3
    expect(await pingTick(vault, S(), T(31, 12), mid)).toBe('wait');
    expect(await pingTick(vault, S(), new Date(2026, 10, 30, 12), mid)).toBe('off');  // the next one would be the 4th ignored: stopped
    expect(await pingTick(vault, S(), new Date(2026, 11, 30, 12), mid)).toBe('off');  // and it stays stopped
    await appOpened(vault);                                                            // the user opens the app
    expect(await pingTick(vault, S(), new Date(2027, 0, 30, 12), mid)).toBe('fire');
  });

  it('a tapped ping resets the back-off', async () => {
    const vault = await createVault('correct horse battery'); await withCard(vault);
    await pingTick(vault, S(), T(1, 12), mid);
    await pingTick(vault, S(), T(5, 12), mid);                                        // ping 1
    await pingTapped(vault);
    expect(await pingTick(vault, S(), T(9, 12), mid)).toBe('fire');                   // plain 3-day gap again, not doubled
  });

  it('the gap and the allowed hours can be changed in Settings', async () => {
    const vault = await createVault('correct horse battery'); await withCard(vault);
    const s = S({ on: true, gapDays: 7, startHour: 14, endHour: 16 });
    const t = scheduleNext(T(1, 12), 7, 14, 16, () => 0.5);
    expect(t.getTime()).toBeGreaterThanOrEqual(T(8, 12).getTime()); expect(t.getHours()).toBe(15);
    await pingTick(vault, s, T(1, 12), () => 0.5);
    expect(await pingTick(vault, s, T(5, 15), () => 0.5)).toBe('wait');
    expect(await pingTick(vault, s, T(9, 15), () => 0.5)).toBe('fire');
  });
});
