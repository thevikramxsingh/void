import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase, type Vault } from './store';
import type { People } from './types';
import { addFeeling } from './feeling';
import { listSteps } from './coping';
import { doIt, lowMoodNoticed, meStrong, nudgeText, offer8 } from './nudge';

beforeEach(async () => { await wipeDatabase(); });

// Made-up people and numbers only.
const T = (day: number, h = 22) => new Date(2026, 9, day, h);
const KABIR = { name: 'Kabir', contact: '+91 98765 43210', message: 'Hey, got 8 minutes to talk? Nothing serious, just need a chat.' };
async function people(vault: Vault, p: People) { await vault.put('people', 'main', p); }

describe('the 8-minute nudge (F20)', () => {
  it('says what it says: the pop-up wording names the person', () => {
    expect(nudgeText(KABIR)).toBe("You know you don't have to sit in this. Send 8 mins to Kabir.");
  });

  it('a missing contact is told at once and never silent: no person saved, and a person with no usable number', async () => {
    const vault = await createVault('correct horse battery');
    const none = await offer8(vault, { trigger: 'tap', key: 'k1' }, T(1));
    expect(none).toMatchObject({ kind: 'no-person' });
    expect((none as any).text).toMatch(/add someone/i);
    await people(vault, { safe: { ...KABIR, contact: '' } });
    const o = await offer8(vault, { trigger: 'tap', key: 'k2' }, T(1, 23));
    expect(o.kind).toBe('show');
    const r = await doIt(vault, (o as any).event.id, T(1, 23));
    // no number: the message is copied and the user is told why
    expect(r).toMatchObject({ action: 'copy', text: KABIR.message, note: expect.stringMatching(/no number/i) });
  });

  it('Do it opens WhatsApp with the message written, logs it, and later asks how it went through the coping steps', async () => {
    const vault = await createVault('correct horse battery');
    await people(vault, { safe: KABIR });
    const o = await offer8(vault, { trigger: 'low-mood', key: 'm1' }, T(2));
    const r = await doIt(vault, (o as any).event.id, T(2));
    expect(r).toEqual({ action: 'open', url: `https://wa.me/919876543210?text=${encodeURIComponent(KABIR.message)}`, text: KABIR.message });
    const steps = await listSteps(vault);
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ type: 'friend', detail: 'Kabir', kind: 'reach-out' });
    expect(steps[0].followUpAt).toBeTruthy();                                // "How did that go?" comes later
  });

  it('Me strong closes it and nothing else happens', async () => {
    const vault = await createVault('correct horse battery');
    await people(vault, { safe: KABIR });
    const o = await offer8(vault, { trigger: 'low-mood', key: 'm1' }, T(2));
    await meStrong(vault, (o as any).event.id, T(2));
    expect(await listSteps(vault)).toHaveLength(0);
  });

  it('shows at most once a day, and never again within 3 days of Me strong', async () => {
    const vault = await createVault('correct horse battery');
    await people(vault, { safe: KABIR });
    const first = await offer8(vault, { trigger: 'low-mood', key: 'a' }, T(2, 9));
    expect(first.kind).toBe('show');
    expect((await offer8(vault, { trigger: 'low-mood', key: 'b' }, T(2, 20))).kind).toBe('held');   // same day
    await meStrong(vault, (first as any).event.id, T(2, 9));
    expect((await offer8(vault, { trigger: 'low-mood', key: 'c' }, T(3, 10))).kind).toBe('held');   // next day, 1 day after Me strong
    expect((await offer8(vault, { trigger: 'low-mood', key: 'd' }, T(4, 10))).kind).toBe('held');   // 2 days
    expect((await offer8(vault, { trigger: 'low-mood', key: 'e' }, T(5, 8))).kind).toBe('held');    // 2 days 23 hours: still inside 3 days
  });

  it('after the 3 days have passed it can show again; asking again for the same message shows the same pop-up until answered', async () => {
    const vault = await createVault('correct horse battery');
    await people(vault, { safe: KABIR });
    const first = await offer8(vault, { trigger: 'low-mood', key: 'a' }, T(2, 9));
    await meStrong(vault, (first as any).event.id, T(2, 9));
    expect((await offer8(vault, { trigger: 'low-mood', key: 'z' }, T(5, 10))).kind).toBe('show');   // 3 days and an hour later
    const again = await offer8(vault, { trigger: 'low-mood', key: 'z' }, T(5, 11));                   // same message, reopened
    expect(again.kind).toBe('show');
    expect((again as any).event.id).toBe((await offer8(vault, { trigger: 'low-mood', key: 'z' }, T(5, 12)) as any).event.id);
  });

  it('the user tapping I\'m low always gets an answer, even inside the limits', async () => {
    const vault = await createVault('correct horse battery');
    await people(vault, { safe: KABIR });
    const a = await offer8(vault, { trigger: 'low-mood', key: 'a' }, T(2, 9));
    await meStrong(vault, (a as any).event.id, T(2, 9));
    expect((await offer8(vault, { trigger: 'tap', key: 't' }, T(2, 10))).kind).toBe('show');
  });

  it('a feeling of 2 out of 5 or below triggers it, 3 or above does not; low mood counts only when detection is on and the message is not heavy', async () => {
    const vault = await createVault('correct horse battery');
    expect((await addFeeling(vault, 3, '', T(2))).trigger).toBe(false);
    expect((await addFeeling(vault, 2, 'flat', T(2))).trigger).toBe(true);
    expect((await addFeeling(vault, 1, '', T(2))).trigger).toBe(true);
    const low = [{ id: 'a', role: 'user', flags: { lowMood: true } }, { id: 'b', role: 'void' }];
    expect(lowMoodNoticed(low, undefined, null)).toBe(true);
    expect(lowMoodNoticed(low, false, null)).toBe(false);
    expect(lowMoodNoticed([{ id: 'a', role: 'user', flags: { lowMood: true, heavy: true } }, { id: 'b', role: 'void' }], true, null)).toBe(false);
    expect(lowMoodNoticed(low, true, 'a')).toBe(false);
  });
});
