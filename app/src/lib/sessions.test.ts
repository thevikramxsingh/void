import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { BadDate, formatWhen, gapWords, listSessions, parseWhen, QUESTIONS, removeSession, saveSession, trends } from './sessions';

beforeEach(async () => { await wipeDatabase(); });

// Meera's made-up story: a first session, a skip, a long break and a rejoin, with her answers.
async function meera(vault: Awaited<ReturnType<typeof createVault>>) {
  await saveSession(vault, { kind: 'first', when: 'January 2024' });
  await saveSession(vault, { kind: 'attended', when: '2024-02-08' });
  await saveSession(vault, { kind: 'skipped', when: '2024-03-14', why: 'work deadline and I was too tired', helped: 'a walk with Tanvi' });
  await saveSession(vault, { kind: 'break', when: 'around April 2024', why: 'busy months at work, no energy' });
  await saveSession(vault, { kind: 'rejoined', when: '2025-01', why: 'the 2 am spirals came back' });
}

describe('session tracker and trends (F23)', () => {
  it('the story example: first session, a skip, a long break and a rejoin show in order, with her answers and the gaps', async () => {
    const vault = await createVault('correct horse battery');
    await meera(vault);
    const list = await listSessions(vault);
    expect(list.map((e) => e.kind)).toEqual(['first', 'attended', 'skipped', 'break', 'rejoined']);
    expect(list[2]).toMatchObject({ why: 'work deadline and I was too tired', helped: 'a walk with Tanvi' });
    expect(list[3].why).toBe('busy months at work, no energy');
    expect(list[4].why).toBe('the 2 am spirals came back');
    expect(gapWords(list[3], list[4])).toBe('about 9 months later');      // the long break
    expect(gapWords(list[0], list[1])).toBe('about 3 weeks later');
    expect(gapWords(list[1], list[2])).toBe('5 weeks later');
    expect(gapWords(list[2], list[3])).toBe('about 5 weeks later');
    expect(gapWords(list[0], { ...list[0], when: '2024-01-20' })).toBe('');   // under 3 weeks says nothing
  });

  it('asks the story\'s why-questions only at a skip, a break and a rejoin', () => {
    expect(QUESTIONS.skipped).toEqual({ why: 'Why did you skip?', helped: 'What helped after?' });
    expect(QUESTIONS.break).toEqual({ why: 'Why did it pause?' });
    expect(QUESTIONS.rejoined).toEqual({ why: 'What made you rejoin?' });
    expect(QUESTIONS.attended).toBeUndefined(); expect(QUESTIONS.first).toBeUndefined(); expect(QUESTIONS.cancelled).toBeUndefined();
  });

  it('accepts exact and approximate dates and says so plainly about a date it cannot read', async () => {
    expect(parseWhen('2024-03-14')).toBe('2024-03-14');
    expect(parseWhen('around March 2024')).toBe('2024-03');
    expect(parseWhen('Mar 2024')).toBe('2024-03');
    expect(parseWhen('2024-02-31')).toBeNull(); expect(parseWhen('sometime last spring')).toBeNull(); expect(parseWhen('2024-13')).toBeNull();
    expect(formatWhen('2024-03')).toBe('around Mar 2024'); expect(formatWhen('2024-03-14')).toBe('14 Mar 2024');
    const vault = await createVault('correct horse battery');
    await expect(saveSession(vault, { kind: 'attended', when: 'sometime' })).rejects.toBeInstanceOf(BadDate);
  });

  it('keeps answers only where a question is asked, and can remove an entry', async () => {
    const vault = await createVault('correct horse battery');
    const a = await saveSession(vault, { kind: 'attended', when: '2024-02-08', why: 'ignored', helped: 'ignored' });
    expect(a).toMatchObject({ why: '', helped: '' });
    await removeSession(vault, a.id); expect(await listSessions(vault)).toEqual([]);
  });

  it('trends say what happened in plain words, from the user\'s own entries, and diagnose nothing', async () => {
    const vault = await createVault('correct horse battery');
    await meera(vault);
    await saveSession(vault, { kind: 'skipped', when: '2024-03-28', why: 'work trip' });
    const t = trends(await listSessions(vault));
    expect(t).toContain('You skipped 2 sessions, 2 of them in March.');
    expect(t.some((l) => /^You have had 1 break, starting in April 2024\.$/.test(l))).toBe(true);
    expect(t.some((l) => /^The break from around Apr 2024 lasted about 9 months until you rejoined\.$/.test(l))).toBe(true);
    expect(t.some((l) => /^Usually about \d+ weeks? between sessions\. The longest gap was about 11 months, from/.test(l))).toBe(true);
    expect(t.some((l) => /Words you used more than once about skips and breaks: work \(3\)/.test(l))).toBe(true);
    expect(t.join(' ')).not.toMatch(/depress|anxiety|disorder|diagnos/i);
  });

  it('with nothing logged there is nothing to say', () => { expect(trends([])).toEqual([]); });
});
