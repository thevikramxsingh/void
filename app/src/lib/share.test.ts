import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { briefPdf, emailUrl, listShares, logShare, whatsappShareUrl } from './share';
import type { Brief } from './brief';

beforeEach(async () => { await wipeDatabase(); });

const item = (text: string) => ({ id: text, text });
const brief: Brief = { id: 'b1', version: 3, createdAt: '2026-11-28T10:00:00.000Z', fromCards: [], sections: {
  overview: { items: [item('I freeze when put on the spot.')], edited: false }, help: { items: [], edited: false },
  situation: { items: [item('Review (moved) twice \\ again')], edited: false }, task: { items: [], edited: false }, action: { items: [], edited: false }, result: { items: [], edited: false } } };
const text = (b: Uint8Array<ArrayBuffer>) => new TextDecoder('latin1').decode(b);

describe('sharing (F12)', () => {
  it('the PDF has the chosen name, the date, the version and the footer; threads only when chosen', () => {
    const t = { id: 't', a: 'c1', b: 'c2', kind: 'pattern', label: 'same pattern: manager', reason: 'Both about the manager.', quotes: ['a', 'b'], by: 'void', createdAt: '', updatedAt: '' } as any;
    const cards = [{ id: 'c1', title: 'Froze' }, { id: 'c2', title: 'No sleep' }] as any;
    const now = new Date('2026-11-28T12:00:00Z');
    const plain = text(briefPdf(brief, { name: 'Meera', threads: false }, cards, [t], now));
    expect(plain.startsWith('%PDF-1.4')).toBe(true);
    expect(plain).toContain('(Meera)'); expect(plain).toContain('version 3'); expect(plain).toContain('28 November 2026');
    expect(plain).toContain('Prepared by Meera with Void. Not a clinical document.');
    expect(plain).toContain('Review \\(moved\\) twice \\\\ again');
    expect(plain).not.toContain('same pattern');
    expect(text(briefPdf(brief, { name: 'Meera', threads: true }, cards, [t], now))).toContain('same pattern: manager: Froze and No sleep');
  });

  it('the pdf has a valid cross-reference table', () => {
    const s = text(briefPdf(brief, { name: 'M', threads: false }, [], []));
    const start = Number(s.match(/startxref\n(\d+)/)![1]);
    expect(s.slice(start, start + 4)).toBe('xref');
    const offs = [...s.matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offs.forEach((o, i) => expect(s.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
  });

  it('email and WhatsApp drafts carry the message; every share is logged with who, how and when', async () => {
    expect(emailUrl('dr@example.com', 'Meera', 3)).toMatch(/^mailto:dr%40example\.com\?subject=.*version%203/);
    expect(whatsappShareUrl('+91 98765 43210', 'Meera', 3)).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(whatsappShareUrl('12', 'Meera', 3)).toBeNull();
    const vault = await createVault('correct horse battery');
    await logShare(vault, { briefId: 'b1', briefVersion: 3, to: 'Dr Rao', how: 'email', threads: false });
    await logShare(vault, { briefId: 'b1', briefVersion: 3, to: 'Dr Rao', how: 'download', threads: true });
    const all = await listShares(vault);
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ to: 'Dr Rao', briefVersion: 3 });
  });
});
