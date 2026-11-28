import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { askStillYourPerson, needsCheck, offerable } from './people';
import type { Card } from './cards';

beforeEach(async () => { await wipeDatabase(); });

const DAY = 864e5;
const card = (id: string, title: string, summary: string, ageDays: number, people: string[] = []): Card => {
  const at = new Date(Date.now() - ageDays * DAY).toISOString();
  return { id, title, summary, points: [], sources: [], tags: { people, feelings: [], places: [] }, createdAt: at, updatedAt: at };
};
const kabir = { name: 'Kabir', contact: '919876543210', message: 'hi' };
const doc = { name: 'Dr Rao', contact: '', message: 'hi' };

describe('who a heavy-moment offer may name (made-up story: Meera and Kabir)', () => {
  it('offers both when nothing recent mentions them', async () => {
    const vault = await createVault('correct horse battery');
    const r = await offerable(vault, { safe: kabir, therapist: doc });
    expect(r).toMatchObject({ safe: kabir, therapist: doc, held: [] });
  });

  it('after she falls out with Kabir, a heavy moment does not offer Kabir, but still offers her therapist', async () => {
    const vault = await createVault('correct horse battery');
    await vault.put('cards', 'c1', card('c1', 'The fight with Kabir', 'Kabir said I was selfish and I have not replied.', 5, ['Kabir']));
    const r = await offerable(vault, { safe: kabir, therapist: doc });
    expect(r.safe).toBeUndefined();
    expect(r.therapist).toEqual(doc);
    expect(r.held).toEqual(['Kabir']);
  });

  it('an old card does not hold Kabir back, and a name inside another word does not count', async () => {
    const vault = await createVault('correct horse battery');
    await vault.put('cards', 'c1', card('c1', 'An old fight with Kabir', 'Long ago.', 200, ['Kabir']));
    await vault.put('cards', 'c2', card('c2', 'Kabirs sweet shop', 'Nothing to do with him.', 3));
    expect((await offerable(vault, { safe: kabir })).safe).toEqual(kabir);
  });
});

describe('"Is Kabir still your person?"', () => {
  it('is asked when never confirmed or older than 90 days, not before', () => {
    const now = Date.parse('2027-03-01T00:00:00Z');
    expect(needsCheck(undefined, now)).toBe(false);
    expect(needsCheck(kabir, now)).toBe(true);
    expect(needsCheck({ ...kabir, confirmedAt: '2027-01-15T00:00:00Z' }, now)).toBe(false);
    expect(needsCheck({ ...kabir, confirmedAt: '2026-10-01T00:00:00Z' }, now)).toBe(true);
  });
});

describe('the check is for calm moments only', () => {
  it('is not asked while a heavy message from the last day is on screen', () => {
    const now = Date.parse('2027-03-01T12:00:00Z');
    const people = { safe: kabir };
    expect(askStillYourPerson(people, [], now)).toBe(true);
    expect(askStillYourPerson(people, [{ createdAt: '2027-03-01T09:00:00Z', flags: { heavy: true } }], now)).toBe(false);
    expect(askStillYourPerson(people, [{ createdAt: '2027-02-20T09:00:00Z', flags: { heavy: true } }], now)).toBe(true);
  });
});
