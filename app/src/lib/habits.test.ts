import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { addWater, getDay, logToday, setMeals, setWorkout, weekEnding } from './habits';

beforeEach(async () => { await wipeDatabase(); });

const D = (day: number) => new Date(2026, 9, day, 21);   // October 2026, local time

describe('habit tracker (F19)', () => {
  it("today is logged with one click each: workout yes or no, meals 0 to 3, water glasses with a plus button", async () => {
    const vault = await createVault('correct horse battery');
    expect(await getDay(vault, D(8))).toMatchObject({ date: '2026-10-08', workout: null, food: null, water: 0 });
    await setWorkout(vault, D(8), true);
    await setMeals(vault, D(8), 2);
    await addWater(vault, D(8), 1); await addWater(vault, D(8), 1); await addWater(vault, D(8), 1);
    expect(await getDay(vault, D(8))).toMatchObject({ workout: true, food: 2, water: 3 });
    expect((await getDay(vault, D(9))).water).toBe(0);                    // another day starts empty
  });

  it('meals stay between 0 and 3 and water never goes below 0, however many clicks', async () => {
    const vault = await createVault('correct horse battery');
    await setMeals(vault, D(8), 7); expect((await getDay(vault, D(8))).food).toBe(3);
    await setMeals(vault, D(8), -2); expect((await getDay(vault, D(8))).food).toBe(0);
    await addWater(vault, D(8), -1); expect((await getDay(vault, D(8))).water).toBe(0);
    await addWater(vault, D(8), 1); await addWater(vault, D(8), -1); expect((await getDay(vault, D(8))).water).toBe(0);
  });

  it('a workout can be set to no and back, and holds an optional note', async () => {
    const vault = await createVault('correct horse battery');
    await setWorkout(vault, D(8), false);
    expect((await getDay(vault, D(8))).workout).toBe(false);
    await setWorkout(vault, D(8), true, 'ran 3 km');
    expect(await getDay(vault, D(8))).toMatchObject({ workout: true, workoutNote: 'ran 3 km' });
    await logToday(vault, D(8), { workout: null });                       // clearing it puts it back to not logged
    expect((await getDay(vault, D(8))).workout).toBeNull();
  });

  it('the weekly view lists seven days ending today, oldest first; a day with nothing logged is empty, not zero or a miss, and there is no streak', async () => {
    const vault = await createVault('correct horse battery');
    await setWorkout(vault, D(5), true); await setMeals(vault, D(5), 3); await addWater(vault, D(5), 1);
    await setMeals(vault, D(8), 1);
    const w = await weekEnding(vault, D(8));
    expect(w.map((d) => d.date)).toEqual(['2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08']);
    expect(w[3]).toMatchObject({ workout: true, food: 3, water: 1 });
    expect(w[1]).toMatchObject({ workout: null, food: null, water: 0, logged: false });   // nothing logged: not a failure
    expect(w[6].logged).toBe(true);
    expect(Object.keys(w[3])).not.toContain('streak');
  });
});
