// Writes a backup file holding a made-up story with many moments, so the browser can check the story views stay quick.
// Run by e2e/perf.mjs through vite-node. Made-up data only.
import 'fake-indexeddb/auto';
import { writeFileSync } from 'node:fs';
import { createVault, makeBackup } from '../src/lib/store';

const out = process.argv[2], N = Number(process.argv[3] ?? 250);
const vault = await createVault('correct horse battery');
await vault.put('profile', 'me', { adultConfirmed: true, therapy: 'not-now', createdAt: new Date().toISOString() });
await vault.put('settings', 'main', { provider: 'gemini', apiKey: 'AIza' + 'x'.repeat(35), lockMinutes: 60, backupReminder: false });
const eps: string[] = [];
for (let c = 0; c < 6; c++) {
  await vault.put('chapters', `ch${c}`, { id: `ch${c}`, name: `Chapter ${c}`, description: '', order: c, createdAt: '2026-01-01T00:00:00.000Z' });
  for (let e = 0; e < 4; e++) { const id = `e${c}${e}`; eps.push(id); await vault.put('episodes', id, { id, chapterId: `ch${c}`, name: `Episode ${c}.${e}`, order: e, cardIds: [] }); }
}
for (let i = 0; i < N; i++) {
  const id = `m${i}`;
  await vault.put('moments', id, { id, episodeId: eps[i % eps.length], title: `Moment ${i}`, what: `Something happened, number ${i}.`, felt: 'It felt heavy.', wish: '', blame: '', emoji: '😶', color: '#6f8b94',
    sources: [], mentions: i % 7 === 0 ? [{ kind: 'moment', id: `m${(i + 3) % N}` }] : [], dropped: [], byVoid: false,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(), updatedAt: '2026-01-01T00:00:00.000Z' });
}
writeFileSync(out, JSON.stringify(await makeBackup(vault)));
