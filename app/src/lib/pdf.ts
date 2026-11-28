// A small PDF writer for the brief: plain text on A4 pages, one built-in font, no library and no network.
// Limits: only Latin letters print (accented ones too); other scripts show as "?" (decision C42).
export interface PdfLine { text: string; size?: number; bold?: boolean; gap?: number }

const W = 595, H = 842, M = 56, FOOT = 40;
const latin = (s: string) => [...s.normalize('NFC')].map((c) => { const n = c.codePointAt(0)!; return n < 256 ? c : n === 0x2019 || n === 0x2018 ? "'" : n === 0x201c || n === 0x201d ? '"' : n === 0x2013 || n === 0x2014 ? '-' : '?'; }).join('');
const esc = (s: string) => s.replace(/[\\()]/g, '\\$&');

/** Helvetica is about half an em wide per character; wrapping by that is close enough for a clean page. */
function wrap(text: string, size: number, bold: boolean): string[] {
  const max = Math.floor((W - 2 * M) / (size * (bold ? 0.56 : 0.52)));
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let cur = '';
    for (const w of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length > max && cur) { out.push(cur); cur = w; } else cur = next;
    }
    out.push(cur);
  }
  return out;
}

/** Builds the PDF. `footer` is printed at the bottom of every page, with its page number. */
export function makePdf(lines: PdfLine[], footer: string): Uint8Array<ArrayBuffer> {
  const pages: string[][] = [[]];
  let y = H - M;
  for (const l of lines) {
    const size = l.size ?? 11, lead = size * 1.4;
    y -= l.gap ?? 0;
    for (const t of wrap(latin(l.text), size, !!l.bold)) {
      if (y - lead < M + FOOT) { pages.push([]); y = H - M; }
      y -= lead;
      pages[pages.length - 1].push(`BT /${l.bold ? 'F2' : 'F1'} ${size} Tf ${M} ${y.toFixed(1)} Td (${esc(t)}) Tj ET`);
    }
  }
  const objs: string[] = [];
  const n = pages.length;
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] /Count ${n} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((p, i) => {
    const body = [...p, `BT /F1 9 Tf ${M} ${M - 10} Td (${esc(latin(footer))}   Page ${i + 1} of ${n}) Tj ET`].join('\n');
    objs[5 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`;
    objs[6 + i * 2] = `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  });
  let out = '%PDF-1.4\n'; const off: number[] = [];
  for (let i = 1; i < objs.length; i++) { off[i] = out.length; out += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${off.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0) & 255);
}
