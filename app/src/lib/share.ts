// Sharing the brief (F12): the PDF, the email and WhatsApp drafts, and a record of every share. No AI, no server.
// Browsers cannot attach a file for the user, so the PDF is downloaded and the user attaches it themselves.
import type { Vault } from './store';
import { SECTIONS, SECTION_TITLES, type Brief } from './brief';
import type { Thread } from './threads';
import type { Card } from './cards';
import { makePdf, type PdfLine } from './pdf';

export type ShareHow = 'download' | 'email' | 'whatsapp' | 'link';
export interface ShareRecord { id: string; briefVersion: number; briefId: string; to: string; how: ShareHow; threads: boolean; createdAt: string }
export interface ShareOptions { name: string; threads: boolean }

export const shareEvents = new EventTarget();

export function briefPdf(b: Brief, o: ShareOptions, cards: Card[], threads: Thread[], now = new Date()): Uint8Array<ArrayBuffer> {
  const title = (id: string) => cards.find((c) => c.id === id)?.title ?? 'a card';
  const lines: PdfLine[] = [
    { text: `${o.name.trim() || 'My brief'}`, size: 20, bold: true },
    { text: `Brief, version ${b.version}. ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, size: 10, gap: 4 },
  ];
  for (const k of SECTIONS) {
    const items = b.sections[k].items;
    if (!items.length) continue;
    lines.push({ text: SECTION_TITLES[k], size: 14, bold: true, gap: 16 });
    for (const i of items) lines.push({ text: `- ${i.text}`, gap: 4 });
  }
  if (o.threads && threads.length) {
    lines.push({ text: 'Links between my cards', size: 14, bold: true, gap: 20 });
    for (const t of threads) lines.push({ text: `- ${t.label}: ${title(t.a)} and ${title(t.b)}. ${t.reason}`, gap: 4 });
  }
  return makePdf(lines, `Prepared by ${o.name.trim() || 'me'} with Void. Not a clinical document.`);
}

export const pdfName = (b: Brief) => `void-brief-v${b.version}.pdf`;

const MESSAGE = (name: string, v: number) => `Hi, I've prepared a short summary of what's been going on for me, to help you get up to speed. It's attached (version ${v}).${name.trim() ? `\n\n${name.trim()}` : ''}`;
export const emailUrl = (to: string, name: string, v: number) =>
  `mailto:${encodeURIComponent(to.trim())}?subject=${encodeURIComponent('My brief')}&body=${encodeURIComponent(MESSAGE(name, v))}`;
export const whatsappShareUrl = (number: string, name: string, v: number): string | null => {
  const digits = number.replace(/[^\d]/g, '');
  return digits.length < 7 ? null : `https://wa.me/${digits}?text=${encodeURIComponent(MESSAGE(name, v))}`;
};

export async function logShare(vault: Vault, r: Omit<ShareRecord, 'id' | 'createdAt'>): Promise<ShareRecord> {
  const full: ShareRecord = { ...r, id: `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`, createdAt: new Date().toISOString() };
  await vault.put('shares', full.id, full);
  shareEvents.dispatchEvent(new Event('change'));
  return full;
}
export async function listShares(vault: Vault): Promise<ShareRecord[]> {
  return (await vault.list<ShareRecord>('shares')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
