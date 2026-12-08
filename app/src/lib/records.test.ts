import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { saveTherapist } from './therapists';
import { saveSession } from './sessions';
import { BadRecord, checkFile, listRecords, MAX_FILE, removeRecord, scoreSeries, saveRecord, searchAll } from './records';

beforeEach(async () => { await wipeDatabase(); });
const file = { name: 'rx.jpg', type: 'image/jpeg', data: 'data:image/jpeg;base64,AAAA' };   // made-up bytes

describe('records hub (F24)', () => {
  it('a prescription photo with a medicine name is found later by searching that name (any case, part of a word), and not by another', async () => {
    const vault = await createVault('correct horse battery');
    await saveRecord(vault, { kind: 'prescription', title: 'Sertralex 50', date: '2026-10-02', note: 'after the first visit', file });
    await saveRecord(vault, { kind: 'bill', title: 'Dr Rao, session', date: '2026-10-03', amount: 1500, note: '' });
    expect((await searchAll(vault, 'sertralex')).map((h) => h.title)).toEqual(['Sertralex 50']);
    expect((await searchAll(vault, 'SERTRA 50'))).toHaveLength(1);
    expect((await searchAll(vault, 'prescription')).map((h) => h.title)).toEqual(['Sertralex 50']);   // by kind
    expect((await searchAll(vault, 'rx.jpg'))).toHaveLength(1);                                        // by file name
    expect(await searchAll(vault, 'zzz')).toEqual([]); expect(await searchAll(vault, '   ')).toEqual([]);
    expect((await searchAll(vault, '1500'))[0].title).toBe('Dr Rao, session');                         // by amount
  });

  it('search also looks through the therapist book and the sessions timeline', async () => {
    const vault = await createVault('correct horse battery');
    await saveTherapist(vault, { name: 'Dr Rao', notes: 'evening slots worked for me' });
    await saveSession(vault, { kind: 'skipped', when: '2024-03-14', why: 'work deadline' });
    expect((await searchAll(vault, 'evening')).map((h) => h.source)).toEqual(['therapist']);
    expect((await searchAll(vault, 'deadline')).map((h) => h.source)).toEqual(['session']);
  });

  it('keeps what it needs and says so plainly when something is missing', async () => {
    const vault = await createVault('correct horse battery');
    await expect(saveRecord(vault, { kind: 'medicine', title: ' ', date: '2026-10-02', note: '' })).rejects.toBeInstanceOf(BadRecord);
    await expect(saveRecord(vault, { kind: 'medicine', title: 'X', date: '', note: '' })).rejects.toThrow(/date/i);
    await expect(saveRecord(vault, { kind: 'score', title: 'PHQ-9', date: '2026-10-02', note: '' })).rejects.toThrow(/value/i);
    await expect(saveRecord(vault, { kind: 'bill', title: 'b', date: '2026-10-02', amount: -5, note: '' })).rejects.toThrow(/amount/i);
    const r = await saveRecord(vault, { kind: 'medicine', title: 'Sertralex', date: '2026-10-02', amount: 99, value: 9, note: ' 50 mg ' });
    expect(r).toEqual({ id: r.id, kind: 'medicine', title: 'Sertralex', date: '2026-10-02', note: '50 mg' });   // amount and value belong only to bills and scores
    await removeRecord(vault, r.id); expect(await listRecords(vault)).toEqual([]);
  });

  it('accepts PDF, JPG, PNG and HEIC up to 4 MB, and says why for anything else', () => {
    for (const n of ['a.pdf', 'a.JPG', 'a.jpeg', 'a.png', 'a.HEIC']) expect(checkFile({ name: n, type: '', size: 10 })).toBeNull();
    expect(checkFile({ name: 'photo', type: 'image/heic', size: 10 })).toBeNull();
    expect(checkFile({ name: 'a.exe', type: 'application/x-msdownload', size: 10 })).toMatch(/PDF, JPG, PNG or HEIC/);
    expect(checkFile({ name: 'a.pdf', type: 'application/pdf', size: MAX_FILE + 1 })).toMatch(/4 MB/);
  });

  it('scores are stored as name, value and date, and the series run oldest first per name with no reading of them', async () => {
    const vault = await createVault('correct horse battery');
    for (const [n, d, v] of [['PHQ-9', '2026-09-01', 12], ['GAD-7', '2026-08-01', 9], ['PHQ-9', '2026-07-01', 15], ['PHQ-9', '2026-10-01', 8]] as const) await saveRecord(vault, { kind: 'score', title: n, date: d, value: v, note: '' });
    expect(scoreSeries(await listRecords(vault))).toEqual([
      { name: 'GAD-7', points: [{ date: '2026-08-01', value: 9 }] },
      { name: 'PHQ-9', points: [{ date: '2026-07-01', value: 15 }, { date: '2026-09-01', value: 12 }, { date: '2026-10-01', value: 8 }] }]);
  });
});
