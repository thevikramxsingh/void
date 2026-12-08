// The records hub (F24): bills, medicine names, prescriptions, questionnaire scores and other documents, in one searchable place.
// All of it is stored in the encrypted vault like everything else. A file is kept as a data URL inside the vault. Code only, no AI.
import type { Vault } from './store';
import { listTherapists } from './therapists';
import { listSessions, KIND_LABEL as SESSION_LABEL, formatWhen } from './sessions';

export type RKind = 'bill' | 'medicine' | 'prescription' | 'score' | 'document';
export const RKINDS: RKind[] = ['bill', 'medicine', 'prescription', 'score', 'document'];
export const RKIND_LABEL: Record<RKind, string> = { bill: 'Bill', medicine: 'Medicine', prescription: 'Prescription', score: 'Score', document: 'Document' };
export interface RecordFile { name: string; type: string; data: string }
/** title: the bill's name, the medicine, the score's name (PHQ-9) or the document's name. */
export interface VRecord { id: string; kind: RKind; title: string; date: string; amount?: number; value?: number; note: string; file?: RecordFile }
export const recordEvents = new EventTarget();
const changed = () => recordEvents.dispatchEvent(new Event('change'));

export const MAX_FILE = 4 * 1024 * 1024;
const OK_EXT = /\.(pdf|jpe?g|png|heic|heif)$/i;
export const FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif';
export class BadRecord extends Error {}
/** PDF, JPG, PNG or HEIC, up to 4 MB. The reason is said in plain words. */
export function checkFile(f: { name: string; type: string; size: number }): string | null {
  if (!OK_EXT.test(f.name) && !/^(application\/pdf|image\/(jpeg|png|heic|heif))$/.test(f.type)) return 'Void keeps PDF, JPG, PNG or HEIC files. Pick one of those, or type it in.';
  if (f.size > MAX_FILE) return 'That file is over 4 MB. Pick a smaller one, or type it in.';
  return null;
}

export async function listRecords(vault: Vault): Promise<VRecord[]> {
  return (await vault.list<VRecord>('records2')).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
export async function saveRecord(vault: Vault, r: Omit<VRecord, 'id'> & { id?: string }): Promise<VRecord> {
  const title = r.title.trim();
  if (!title) throw new BadRecord('Give it a name first, like the medicine or the score.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || Number.isNaN(Date.parse(r.date))) throw new BadRecord('Pick a date.');
  if (r.kind === 'score' && (r.value === undefined || Number.isNaN(r.value))) throw new BadRecord('A score needs its value, a number.');
  if (r.kind === 'bill' && r.amount !== undefined && (Number.isNaN(r.amount) || r.amount < 0)) throw new BadRecord('The amount must be a number.');
  const full: VRecord = { id: r.id ?? `rc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, kind: r.kind, title, date: r.date,
    ...(r.kind === 'bill' && r.amount !== undefined ? { amount: r.amount } : {}), ...(r.kind === 'score' ? { value: r.value } : {}), note: r.note.trim(), ...(r.file ? { file: r.file } : {}) };
  await vault.put('records2', full.id, full); changed(); return full;
}
export async function removeRecord(vault: Vault, id: string): Promise<void> { await vault.remove('records2', id); changed(); }

/** One line per score name, oldest first. No reading of the numbers: the chart only shows them. */
export function scoreSeries(rs: VRecord[]): { name: string; points: { date: string; value: number }[] }[] {
  const by = new Map<string, { date: string; value: number }[]>();
  for (const r of rs) if (r.kind === 'score' && r.value !== undefined) by.set(r.title, [...(by.get(r.title) ?? []), { date: r.date, value: r.value }]);
  return [...by.entries()].map(([name, points]) => ({ name, points: points.sort((a, b) => a.date.localeCompare(b.date)) })).sort((a, b) => a.name.localeCompare(b.name));
}

export interface Hit { source: 'record' | 'therapist' | 'session'; id: string; title: string; detail: string }
/** Every word typed must appear somewhere in the item (any case, any part of a word). Looks through records, the therapist book and the sessions timeline. */
export async function searchAll(vault: Vault, query: string): Promise<Hit[]> {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const has = (text: string) => { const t = text.toLowerCase(); return terms.every((w) => t.includes(w)); };
  const out: Hit[] = [];
  for (const r of await listRecords(vault)) {
    if (has([RKIND_LABEL[r.kind], r.title, r.note, r.date, r.file?.name ?? '', r.amount ?? '', r.value ?? ''].join(' '))) out.push({ source: 'record', id: r.id, title: r.title, detail: `${RKIND_LABEL[r.kind]}, ${r.date}${r.note ? `. ${r.note}` : ''}` });
  }
  for (const t of await listTherapists(vault)) {
    if (has([t.name, t.notes ?? '', t.dates ?? '', t.mode, t.status, t.email, t.phone, t.whatsapp].join(' '))) out.push({ source: 'therapist', id: t.id, title: t.name, detail: `Therapist, ${t.status}${t.notes ? `. ${t.notes}` : ''}` });
  }
  for (const s of await listSessions(vault)) {
    if (has([SESSION_LABEL[s.kind], s.why, s.helped, s.when].join(' '))) out.push({ source: 'session', id: s.id, title: SESSION_LABEL[s.kind], detail: `Session, ${formatWhen(s.when)}${s.why ? `. ${s.why}` : ''}` });
  }
  return out;
}
