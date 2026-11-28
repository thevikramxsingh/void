// Encrypted storage on top of IndexedDB. Records are stored as sealed blobs under "collection:id".
// Later milestones add collections (messages, cards...) through the same put/get/list calls.
import { deriveKey, fromB64, openJson, randomBytes, seal, open, sealJson, toB64, PBKDF2_ITERATIONS, type Sealed } from './crypto';

const DB_NAME = 'void';
const VERIFIER_TEXT = 'void-ok';

export interface Meta { salt: string; iterations: number; verifier: Sealed; createdAt: string }
interface Row { k: string; iv: string; data: string }

function idb<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('meta');
      r.result.createObjectStore('records', { keyPath: 'k' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function withStore<T>(store: 'meta' | 'records', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    const tx = db.transaction(store, mode);
    const out = await fn(tx.objectStore(store));
    await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    return out;
  } finally { db.close(); }
}

export const getMeta = () => withStore('meta', 'readonly', (s) => idb<Meta | undefined>(s.get('main')));
export async function hasVault(): Promise<boolean> { return !!(await getMeta()); }

export class WrongPassphrase extends Error { constructor() { super('Wrong passphrase'); } }

/** A vault is "unlocked" when it holds the derived key. The key lives only in memory. */
export class Vault {
  private key: CryptoKey | null;
  constructor(key: CryptoKey) { this.key = key; }

  lock() { this.key = null; }
  get unlocked() { return this.key !== null; }
  private k(): CryptoKey { if (!this.key) throw new Error('Locked'); return this.key; }

  async put<T>(collection: string, id: string, value: T): Promise<void> {
    const s = await sealJson(this.k(), value);
    await withStore('records', 'readwrite', (st) => idb(st.put({ k: `${collection}:${id}`, ...s })));
  }
  async get<T>(collection: string, id: string): Promise<T | undefined> {
    const key = this.k();
    const row = await withStore('records', 'readonly', (st) => idb<Row | undefined>(st.get(`${collection}:${id}`)));
    return row ? openJson<T>(key, row) : undefined;
  }
  async list<T>(collection: string): Promise<T[]> {
    const key = this.k();
    const rows = await withStore('records', 'readonly', (st) => idb<Row[]>(st.getAll()));
    const mine = rows.filter((r) => r.k.startsWith(collection + ':'));
    return Promise.all(mine.map((r) => openJson<T>(key, r)));
  }
  async remove(collection: string, id: string): Promise<void> {
    await withStore('records', 'readwrite', (st) => idb(st.delete(`${collection}:${id}`)));
  }
  /** Every record, still sealed. Used by backup. */
  async rawRows(): Promise<Row[]> {
    this.k();
    return withStore('records', 'readonly', (st) => idb<Row[]>(st.getAll())); }
  /** For tests and future bulk work */
  async raw() { return { key: this.k() }; }
}

/** First-time setup: choose a passphrase. */
export async function createVault(passphrase: string): Promise<Vault> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  const meta: Meta = {
    salt: toB64(salt), iterations: PBKDF2_ITERATIONS,
    verifier: await seal(key, new TextEncoder().encode(VERIFIER_TEXT)),
    createdAt: new Date().toISOString(),
  };
  await withStore('meta', 'readwrite', (s) => idb(s.put(meta, 'main')));
  return new Vault(key);
}

async function verify(meta: Meta, passphrase: string): Promise<CryptoKey> {
  const key = await deriveKey(passphrase, fromB64(meta.salt), meta.iterations);
  try {
    const pt = new TextDecoder().decode(await open(key, meta.verifier));
    if (pt !== VERIFIER_TEXT) throw new WrongPassphrase();
  } catch { throw new WrongPassphrase(); }
  return key;
}

export async function unlockVault(passphrase: string): Promise<Vault> {
  const meta = await getMeta();
  if (!meta) throw new Error('No vault');
  return new Vault(await verify(meta, passphrase));
}

// ---- Backup and restore ----

export interface BackupFile { format: 'void-backup'; version: 1; exportedAt: string; meta: Meta; rows: Row[] }

export async function makeBackup(vault: Vault): Promise<BackupFile> {
  const meta = await getMeta();
  if (!meta) throw new Error('No vault');
  return { format: 'void-backup', version: 1, exportedAt: new Date().toISOString(), meta, rows: await vault.rawRows() };
}

export function backupFileName(d = new Date()): string {
  return `void-backup-${d.toISOString().slice(0, 10)}.void`;
}

export class BadBackupFile extends Error { constructor() { super('Not a Void backup'); } }

export function parseBackup(text: string): BackupFile {
  let b: BackupFile;
  try { b = JSON.parse(text); } catch { throw new BadBackupFile(); }
  if (!b || b.format !== 'void-backup' || b.version !== 1 || !b.meta || !Array.isArray(b.rows)) throw new BadBackupFile();
  return b;
}

/** Checks the passphrase against the backup, then replaces whatever is on this device. */
export async function restoreBackup(b: BackupFile, passphrase: string): Promise<Vault> {
  const key = await verify(b.meta, passphrase); // throws WrongPassphrase before touching anything
  await wipeDatabase();
  await withStore('meta', 'readwrite', (s) => idb(s.put(b.meta, 'main')));
  await withStore('records', 'readwrite', async (s) => { for (const r of b.rows) await idb(s.put(r)); return undefined; });
  return new Vault(key);
}

// ---- Delete everything ----

export async function wipeDatabase(): Promise<void> {
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = () => res(); r.onerror = () => rej(r.error); r.onblocked = () => res();
  });
}

export async function deleteEverything(): Promise<void> {
  await wipeDatabase();
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* ignore */ }
  try { if ('caches' in globalThis) for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
  try { if (navigator.serviceWorker) for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch { /* ignore */ }
}
