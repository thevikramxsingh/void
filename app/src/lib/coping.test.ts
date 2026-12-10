import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { spiralNoticed, addToldStep, followUpsDue, listSteps, rateStep, suggestStep, tryStep } from './coping';

beforeEach(async () => { await wipeDatabase(); });

const AT = (h: number, m = 0) => new Date(2026, 11, 8, h, m);   // made-up local times

describe('"This helped last time" (F17)', () => {
  it('has nothing to suggest for a new user, who is asked what usually helps instead, and the answer is saved as their own step', async () => {
    const vault = await createVault('correct horse battery');
    expect(await suggestStep(vault, AT(2))).toBeNull();
    await addToldStep(vault, { type: 'walk', detail: '' }, AT(2));
    const s = await suggestStep(vault, AT(2, 5));
    expect(s?.text).toBe('You said a walk usually helps.');
    expect((await listSteps(vault))).toHaveLength(1);
  });

  it('suggests one thing, always one of the user\'s own logged steps, in the template wording with the time of day when it fits', async () => {
    const vault = await createVault('correct horse battery');
    const walk = await tryStep(vault, { type: 'walk', detail: '' }, AT(2));
    await rateStep(vault, walk.id, 5, 'felt lighter');
    const friend = await tryStep(vault, { type: 'friend', detail: 'Tanvi' }, AT(15));
    await rateStep(vault, friend.id, 4, '');
    const s = (await suggestStep(vault, AT(2, 10)))!;
    expect(s.text).toBe('A walk at 2am helped last time. You felt lighter after.');
    expect(s.step).toMatchObject({ type: 'walk' });
    const logged = new Set((await listSteps(vault)).map((x) => `${x.type}|${x.detail.toLowerCase()}`));
    expect(logged.has(`${s.step.type}|${s.step.detail.toLowerCase()}`)).toBe(true);
    // at another time of day the hour is left out
    expect((await suggestStep(vault, AT(11)))!.text).toBe('A walk helped last time. You felt lighter after.');
  });

  it('the ranking changes after a "didn\'t help" rating, and a step that did not help is not repeated blindly', async () => {
    const vault = await createVault('correct horse battery');
    const w1 = await tryStep(vault, { type: 'walk', detail: '' }, AT(10)); await rateStep(vault, w1.id, 5, '');
    const m1 = await tryStep(vault, { type: 'music', detail: '' }, AT(11)); await rateStep(vault, m1.id, 4, '');
    expect((await suggestStep(vault, AT(12)))!.step.type).toBe('walk');
    const w2 = await tryStep(vault, { type: 'walk', detail: '' }, AT(13)); await rateStep(vault, w2.id, 1, 'rain, felt worse');
    expect((await suggestStep(vault, AT(14)))!.step.type).toBe('music');   // the walk dropped
    const m2 = await tryStep(vault, { type: 'music', detail: '' }, AT(15)); await rateStep(vault, m2.id, 2, '');
    expect(await suggestStep(vault, AT(16))).toBeNull();                    // both last felt bad: ask again what helps, repeat nothing blindly
    const w3 = await tryStep(vault, { type: 'walk', detail: '' }, AT(17)); await rateStep(vault, w3.id, 5, '');
    expect((await suggestStep(vault, AT(18)))!.step.type).toBe('walk');     // a later good rating brings it back
  });

  it('asks "how do you feel now?" after 30 minutes, or when the user comes back, and logs the answer against that step', async () => {
    const vault = await createVault('correct horse battery');
    const s = await tryStep(vault, { type: 'music', detail: 'old Kishore songs' }, AT(2));
    expect(await followUpsDue(vault, AT(2, 20), AT(1, 50))).toHaveLength(0);          // app open, too soon
    expect((await followUpsDue(vault, AT(2, 31), AT(1, 50))).map((x) => x.id)).toEqual([s.id]);   // 30 minutes later
    expect((await followUpsDue(vault, AT(2, 10), AT(2, 8))).map((x) => x.id)).toEqual([s.id]);    // the app was reopened after it
    const done = await rateStep(vault, s.id, 4, 'calmer');
    expect(done).toMatchObject({ feltAfter: 4, note: 'calmer' });
    expect(await followUpsDue(vault, AT(5), AT(1, 50))).toHaveLength(0);
  });

  it('the card shows by itself only for a noticed spiral: not with detection off, not for a heavy message, not once put away, not after a newer message', () => {
    const u = (id: string, flags = {}) => ({ id, role: 'user', flags });
    const v = (id: string) => ({ id, role: 'void' });
    const spiral = [u('a', { overthinking: true }), v('b')];
    expect(spiralNoticed(spiral, undefined, null)).toBe(true);
    expect(spiralNoticed(spiral, true, null)).toBe(true);
    expect(spiralNoticed(spiral, false, null)).toBe(false);
    expect(spiralNoticed([u('a', { overthinking: true, heavy: true }), v('b')], true, null)).toBe(false);
    expect(spiralNoticed(spiral, true, 'a')).toBe(false);
    expect(spiralNoticed([...spiral, u('c'), v('d')], true, null)).toBe(false);
    expect(spiralNoticed([u('a')], true, null)).toBe(false);
    // once per topic: after the card came up for 'a', a later flagged message does not bring it up again, but 'a' itself keeps it
    const later = [u('a', { overthinking: true }), v('b'), u('c', { overthinking: true }), v('d')];
    expect(spiralNoticed(later, true, null, null)).toBe(true);
    expect(spiralNoticed(later, true, null, 'a')).toBe(false);
    expect(spiralNoticed(spiral, true, null, 'a')).toBe(true);
  });
});
