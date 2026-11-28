import { beforeEach, describe, expect, it } from 'vitest';
import { createVault, unlockVault, hasVault, makeBackup, parseBackup, restoreBackup, deleteEverything, wipeDatabase, WrongPassphrase, BadBackupFile } from './store';
import { checkKey, maskKey } from './providers';
import { passphraseStrength } from './passphrase';

beforeEach(async () => { await wipeDatabase(); });

describe('vault', () => {
  it('round-trips encrypted data and stores nothing readable', async () => {
    const v = await createVault('correct horse battery');
    await v.put('settings', 'main', { key: 'AIzaSECRET123', note: 'hello' });
    expect(await v.get('settings', 'main')).toEqual({ key: 'AIzaSECRET123', note: 'hello' });
    const raw = JSON.stringify(await v.rawRows());
    expect(raw).not.toContain('AIzaSECRET123');
    expect(raw).not.toContain('hello');
  });
  it('unlocks with the right passphrase and rejects the wrong one', async () => {
    const v = await createVault('correct horse battery');
    await v.put('profile', 'me', { name: 'A' });
    v.lock();
    await expect(unlockVault('wrong passphrase')).rejects.toBeInstanceOf(WrongPassphrase);
    const u = await unlockVault('correct horse battery');
    expect(await u.get('profile', 'me')).toEqual({ name: 'A' });
  });
  it('a locked vault refuses to read', async () => {
    const v = await createVault('correct horse battery');
    v.lock();
    await expect(v.get('x', 'y')).rejects.toThrow('Locked');
  });
  it('lists by collection', async () => {
    const v = await createVault('correct horse battery');
    await v.put('cards', '1', { t: 1 }); await v.put('cards', '2', { t: 2 }); await v.put('other', '1', { t: 3 });
    expect((await v.list<{ t: number }>('cards')).map((c) => c.t).sort()).toEqual([1, 2]);
  });
});

describe('backup and restore', () => {
  it('restores into an empty browser with the passphrase', async () => {
    const v = await createVault('correct horse battery');
    await v.put('profile', 'me', { name: 'Meera' });
    const text = JSON.stringify(await makeBackup(v));
    await deleteEverything();
    expect(await hasVault()).toBe(false);
    const r = await restoreBackup(parseBackup(text), 'correct horse battery');
    expect(await r.get('profile', 'me')).toEqual({ name: 'Meera' });
    expect(await hasVault()).toBe(true);
  });
  it('a wrong passphrase leaves existing data untouched', async () => {
    const a = await createVault('first passphrase ok');
    await a.put('profile', 'me', { name: 'A' });
    const text = JSON.stringify(await makeBackup(a));
    await expect(restoreBackup(parseBackup(text), 'nope nope nope')).rejects.toBeInstanceOf(WrongPassphrase);
    expect(await a.get('profile', 'me')).toEqual({ name: 'A' });
  });
  it('rejects files that are not backups', () => {
    expect(() => parseBackup('hello')).toThrow(BadBackupFile);
    expect(() => parseBackup('{"format":"x"}')).toThrow(BadBackupFile);
  });
  it('delete everything removes the vault', async () => {
    await createVault('correct horse battery');
    await deleteEverything();
    expect(await hasVault()).toBe(false);
  });
});

describe('key check', () => {
  const mk = (status: number) => (async () => new Response('{}', { status })) as unknown as typeof fetch;
  it('accepts a good key', async () => { expect(await checkKey('gemini', 'AIzaxxxxxxxxxxxx', mk(200))).toEqual({ ok: true }); });
  it('explains bad key, no credit, and no network', async () => {
    const bad = await checkKey('openai', 'sk-abc', mk(401));
    expect(bad.ok === false && bad.message).toContain("didn't work");
    const credit = await checkKey('openai', 'sk-abc', mk(429));
    expect(credit.ok === false && credit.message).toContain('run out of credit');
    const off = await checkKey('gemini', 'AIza123', (async () => { throw new TypeError('x'); }) as unknown as typeof fetch);
    expect(off.ok === false && off.message).toContain("Can't reach");
  });
  it('catches empty and spaced keys without a call', async () => {
    expect((await checkKey('gemini', '  ')).ok).toBe(false);
    expect((await checkKey('gemini', 'AIza abc')).ok).toBe(false);
  });
  it('masks keys', () => { expect(maskKey('AIzaSyD1234567890x7Q')).toBe('AIza…x7Q'); });
});

describe('passphrase strength', () => {
  it('rates by length first', () => {
    expect(passphraseStrength('abc').level).toBe(0);
    expect(passphraseStrength('abcdefgh').level).toBe(1);
    expect(passphraseStrength('blue river stone lamp').level).toBe(3);
  });
});
