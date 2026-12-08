import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import type { Therapist } from './therapists';
import type { SessionEntry } from './sessions';
import { attendance, byWhatWorked, compare, EMPTY_PREFS, getPrefs, savePrefs } from './preferences';

beforeEach(async () => { await wipeDatabase(); });

const th = (id: string, name: string, mode: Therapist['mode'], status: Therapist['status'] = 'current'): Therapist => ({ id, name, bookingLink: '', whatsapp: '', email: '', phone: '', mode, status });
let n = 0;
const se = (therapistId: string, kind: SessionEntry['kind']): SessionEntry => ({ id: `s${n++}`, kind, when: `2024-0${1 + (n % 9)}-10`, why: '', helped: '', therapistId });
const many = (id: string, attended: number, missed: number) => [...Array(attended).fill(0).map(() => se(id, 'attended')), ...Array(missed).fill(0).map(() => se(id, 'skipped'))];

describe('preferences vs what works (F25)', () => {
  it('is hidden until there are 2 therapists or 8 sessions, and says why', () => {
    const one = compare(EMPTY_PREFS, [th('a', 'Dr Rao', 'online')], many('a', 5, 2));      // 1 therapist, 7 sessions
    expect(one.shown).toBe(false);
    expect(one.why).toMatch(/at least 2 therapists .* or 8 sessions/);
    expect(one.why).toMatch(/you have 1 and 7/);
    expect(compare(EMPTY_PREFS, [th('a', 'Dr Rao', 'online'), th('b', 'Dr Iyer', 'in person')], []).shown).toBe(true);   // 2 therapists
    expect(compare(EMPTY_PREFS, [th('a', 'Dr Rao', 'online')], many('a', 6, 2)).shown).toBe(true);                       // 8 sessions
  });

  it('the story example: prefers online, attended in-person more regularly', () => {
    const t = [th('a', 'Dr Rao', 'online'), th('b', 'Dr Iyer', 'in person')];
    const c = compare({ ...EMPTY_PREFS, mode: 'online' }, t, [...many('a', 2, 3), ...many('b', 5, 0)]);
    expect(c.shown).toBe(true);
    expect(c.lines).toContain('With Dr Rao you went to 2 of 5 sessions (online).');
    expect(c.lines).toContain('You prefer online, but you attended in person sessions more regularly (5 of 5, against 2 of 5 online).');
  });

  it('when the records agree with the preference it says so, and when a mode has too little data it says what is missing', () => {
    const t = [th('a', 'Dr Rao', 'online'), th('b', 'Dr Iyer', 'in person')];
    expect(compare({ ...EMPTY_PREFS, mode: 'online' }, t, [...many('a', 5, 0), ...many('b', 3, 2)]).lines.join(' ')).toMatch(/your records agree: you attended 5 of 5 online sessions and 3 of 5 in person/);
    expect(compare({ ...EMPTY_PREFS, mode: 'online' }, t, many('b', 4, 0)).lines.join(' ')).toMatch(/can't compare modes yet: it needs at least 2 sessions linked to a online therapist/);
    expect(compare(EMPTY_PREFS, t, []).lines.join(' ')).toMatch(/None of your sessions are linked to a therapist yet/);
  });

  it('counts only sessions linked to that therapist, and skipped or cancelled as not attended', () => {
    const t = [th('a', 'Dr Rao', 'online')];
    const s = [se('a', 'first'), se('a', 'attended'), se('a', 'cancelled'), se('a', 'break'), se('zzz', 'attended'), { ...se('a', 'attended'), therapistId: undefined }];
    expect(attendance(t, s)).toEqual([{ id: 'a', name: 'Dr Rao', mode: 'online', attended: 2, missed: 1, total: 3, rate: 2 / 3 }]);
  });

  it('who should I talk to: the one attended most regularly first, past ones left out, and little data does not rank', () => {
    const t = [th('a', 'Dr Rao', 'online'), th('b', 'Dr Iyer', 'in person'), th('c', 'Dr Das', '', 'considering'), th('d', 'Dr Old', 'online', 'past')];
    expect(byWhatWorked(t, [...many('a', 1, 3), ...many('b', 4, 0)]).map((x) => x.name)).toEqual(['Dr Iyer', 'Dr Rao', 'Dr Das']);
    expect(byWhatWorked(t, many('a', 1, 1)).map((x) => x.name)).toEqual(['Dr Iyer', 'Dr Rao', 'Dr Das']);       // only 2 sessions: no ranking, current first then by name
  });

  it('keeps what the user says they look for, and gives gender, language, budget and traits back as their own notes', async () => {
    const vault = await createVault('correct horse battery');
    expect(await getPrefs(vault)).toEqual(EMPTY_PREFS);
    await savePrefs(vault, { traits: ' patient, direct ', gender: 'woman', mode: 'online', language: 'Hindi, English', budget: 'under 2000 a session' });
    expect(await getPrefs(vault)).toEqual({ traits: 'patient, direct', gender: 'woman', mode: 'online', language: 'Hindi, English', budget: 'under 2000 a session' });
    const t = [th('a', 'Dr Rao', 'online'), th('b', 'Dr Iyer', 'in person')];
    expect(compare(await getPrefs(vault), t, []).lines.join(' ')).toMatch(/kept as your own notes/);
  });
});
