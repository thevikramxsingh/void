import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, wipeDatabase } from './store';
import { addFeeling } from './feeling';
import { SECTIONS, type Brief } from './brief';
import { answerNudge, latestBrief, listTherapists, lowSpell, routeFor, saveTherapist, therapistNudge, requestText } from './therapists';

beforeEach(async () => { await wipeDatabase(); });

// Made-up people only.
const T = (day: number, h = 12) => new Date(2026, 9, day, h);
const base = { name: 'Dr Rao', bookingLink: '', whatsapp: '', email: '', phone: '', mode: '' as const, status: 'current' as const };
const brief = (version: number): Brief => ({ id: `b${version}`, version, createdAt: T(1).toISOString(), sections: Object.fromEntries(SECTIONS.map((k) => [k, { items: [], edited: false }])) } as unknown as Brief);

describe('Just talk to your therapist? (F22)', () => {
  it('a therapist with only an email still works: the email draft opens with the request written', () => {
    const r = routeFor({ ...base, id: 't1', email: 'rao@example.com' }, brief(3));
    expect(r.how).toBe('email');
    expect((r as any).url).toMatch(/^mailto:rao%40example\.com\?subject=/);
    expect(decodeURIComponent((r as any).url)).toContain('version 3');
  });

  it('picks by what the therapist has: booking link, then WhatsApp, then email; a bad link or number is skipped; nothing usable says none', () => {
    const t = { ...base, id: 't', bookingLink: 'https://example.com/book', whatsapp: '+91 98765 43210', email: 'a@b.co' };
    expect(routeFor(t).how).toBe('link');
    expect(routeFor({ ...t, bookingLink: 'javascript:alert(1)' }).how).toBe('whatsapp');
    expect(routeFor({ ...t, bookingLink: 'not a link', whatsapp: '12' }).how).toBe('email');
    expect(routeFor({ ...t, bookingLink: '', whatsapp: '', email: 'nope', phone: '+91 99999 11111' }).how).toBe('none');
    expect((routeFor(t) as any).url).toBe('https://example.com/book');
  });

  it('the brief that goes is always the latest version, and with no brief the request does not promise one', async () => {
    const vault = await createVault('correct horse battery');
    expect(await latestBrief(vault)).toBeUndefined();
    expect(requestText(base)).not.toMatch(/attach/);
    await vault.put('briefs', 'b1', brief(1)); await vault.put('briefs', 'b2', brief(2));
    expect((await latestBrief(vault))!.version).toBe(2);
    await vault.put('briefs', 'b3', brief(3));
    expect((await latestBrief(vault))!.version).toBe(3);
  });

  it('the book holds only what the user added, current therapists first', async () => {
    const vault = await createVault('correct horse battery');
    expect(await listTherapists(vault)).toEqual([]);
    await saveTherapist(vault, { name: 'Dr Iyer', status: 'past' }); await saveTherapist(vault, { name: 'Dr Rao', status: 'current', email: 'rao@example.com' });
    expect((await listTherapists(vault)).map((t) => t.name)).toEqual(['Dr Rao', 'Dr Iyer']);
  });

  it('a low spell is two or more low feelings in the last 7 days', async () => {
    const vault = await createVault('correct horse battery');
    await addFeeling(vault, 2, '', T(1)); expect(await lowSpell(vault, T(2))).toBe(false);
    await addFeeling(vault, 1, '', T(3)); expect(await lowSpell(vault, T(4))).toBe(true);
    expect(await lowSpell(vault, T(12))).toBe(false);          // the first one is more than 7 days old
  });

  it('the automatic nudge shows at most once a week, and not within 7 days of "No, lemme overthink this"', async () => {
    const vault = await createVault('correct horse battery');
    const a = await therapistNudge(vault, { trigger: 'booster', key: 'k1' }, T(1));
    expect(a.kind).toBe('show');
    expect((await therapistNudge(vault, { trigger: 'booster', key: 'k1' }, T(1, 13))).kind).toBe('show');   // same cause, still unanswered: the same prompt
    await answerNudge(vault, (a as any).event.id, 'overthink', T(1, 14));
    expect((await therapistNudge(vault, { trigger: 'booster', key: 'k1' }, T(1, 15))).kind).toBe('held');
    expect((await therapistNudge(vault, { trigger: 'low-spell', key: 'k2' }, T(5))).kind).toBe('held');     // within the week
    const b = await therapistNudge(vault, { trigger: 'low-spell', key: 'k2' }, T(9));
    expect(b.kind).toBe('show');                                                                            // a week on
    await answerNudge(vault, (b as any).event.id, 'sure', T(9));
    expect((await therapistNudge(vault, { trigger: 'booster', key: 'k3' }, T(12))).kind).toBe('held');
  });

  it('a tap on Book a session is always answered, even right after a no', async () => {
    const vault = await createVault('correct horse battery');
    const a = await therapistNudge(vault, { trigger: 'booster', key: 'k1' }, T(1));
    await answerNudge(vault, (a as any).event.id, 'overthink', T(1));
    expect((await therapistNudge(vault, { trigger: 'tap', key: 'tap-1' }, T(2))).kind).toBe('show');
  });
});
