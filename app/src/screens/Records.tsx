// Therapy, then Records (F24): bills, medicines, prescriptions, scores and other documents, one search over everything.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { BadRecord, checkFile, FILE_ACCEPT, listRecords, RKIND_LABEL, RKINDS, recordEvents, removeRecord, saveRecord, scoreSeries, searchAll, type Hit, type RKind, type RecordFile, type VRecord } from '../lib/records';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function RecordsSection({ vault }: { vault: Vault }) {
  const [rs, setRs] = useState<VRecord[]>([]);
  const [adding, setAdding] = useState<VRecord | 'new' | null>(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[] | null>(null);
  useEffect(() => {
    let live = true; const load = () => void listRecords(vault).then((l) => { if (live) setRs(l); });
    load(); recordEvents.addEventListener('change', load);
    return () => { live = false; recordEvents.removeEventListener('change', load); };
  }, [vault]);
  useEffect(() => { let live = true; if (!q.trim()) { setHits(null); return; } void searchAll(vault, q).then((h) => { if (live) setHits(h); }); return () => { live = false; }; }, [vault, q, rs]);
  const series = scoreSeries(rs);
  return <section className="stack" aria-label="Records">
    <div className="row spread"><h2>Records</h2>{adding === null && <button onClick={() => setAdding('new')}>Add a record</button>}</div>
    <input type="search" aria-label="Search my records" placeholder="Search records, therapists and sessions" value={q} onChange={(e) => setQ(e.target.value)} />
    {hits && <div className="stack" role="region" aria-label="Search results">
      {hits.length === 0 ? <p className="muted small">Nothing found for "{q.trim()}".</p> : hits.map((h) => <div className="item" key={`${h.source}-${h.id}`}><h3>{h.title}</h3><p className="small muted">{h.detail}</p></div>)}</div>}
    {adding !== null && <RecordForm vault={vault} start={adding === 'new' ? null : adding} done={() => setAdding(null)} />}
    {rs.length === 0 && adding === null && <p className="muted small">Add a bill, a medicine, a prescription, a score or any document. A photo or PDF is fine, or type it in.</p>}
    {series.length > 0 && <article className="item stack" aria-label="Scores over time"><h3>Scores over time</h3>{series.map((s) => <Chart key={s.name} name={s.name} points={s.points} />)}
      <p className="small muted">Void shows your scores. It doesn't read them.</p></article>}
    {rs.map((r) => <article className="item" key={r.id}>
      <div className="row spread"><h3>{r.title}</h3><span className="small muted">{RKIND_LABEL[r.kind]}, {r.date}</span></div>
      {(r.amount !== undefined || r.value !== undefined) && <p className="small">{r.amount !== undefined ? `Amount: ${r.amount}` : `Value: ${r.value}`}</p>}
      {r.note && <p className="small">{r.note}</p>}
      {r.file && (r.file.type.startsWith('image/') && !/heic|heif/.test(r.file.type) ? <a href={r.file.data} download={r.file.name}><img src={r.file.data} alt={`${r.title} (${r.file.name})`} style={{ maxWidth: '12em', maxHeight: '9em' }} /></a>
        : <a className="small" href={r.file.data} download={r.file.name}>Open {r.file.name}</a>)}
      <div className="row"><button className="link" onClick={() => setAdding(r)}>Edit</button><button className="link" onClick={() => void removeRecord(vault, r.id)}>Remove</button></div>
    </article>)}
  </section>;
}

/** A plain line chart: the numbers and dates, nothing read into them. */
function Chart({ name, points }: { name: string; points: { date: string; value: number }[] }) {
  const W = 320, H = 90, P = 6;
  const vs = points.map((p) => p.value), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const t0 = Date.parse(points[0].date), t1 = Date.parse(points[points.length - 1].date), tspan = t1 - t0 || 1;
  const xy = points.map((p) => [P + ((Date.parse(p.date) - t0) / tspan) * (W - 2 * P), H - P - ((p.value - lo) / span) * (H - 2 * P)] as const);
  return <figure className="stack" aria-label={`${name} chart`}><figcaption className="small"><b>{name}</b> <span className="muted">{points.map((p) => `${p.value} (${p.date})`).join(', ')}</span></figcaption>
    <svg width={W} height={H} role="img" aria-label={`${name} from ${points[0].date} to ${points[points.length - 1].date}`}>
      <polyline points={xy.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth={1.5} />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.5} fill="currentColor" />)}</svg></figure>;
}

function RecordForm({ vault, start, done }: { vault: Vault; start: VRecord | null; done: () => void }) {
  const [kind, setKind] = useState<RKind>(start?.kind ?? 'prescription');
  const [title, setTitle] = useState(start?.title ?? '');
  const [date, setDate] = useState(start?.date ?? today());
  const [num, setNum] = useState(String(start?.amount ?? start?.value ?? ''));
  const [note, setNote] = useState(start?.note ?? '');
  const [file, setFile] = useState<RecordFile | undefined>(start?.file);
  const [err, setErr] = useState('');
  const pick = (f?: File) => {
    if (!f) return;
    const bad = checkFile(f); if (bad) { setErr(bad); return; }
    const r = new FileReader(); r.onload = () => { setErr(''); setFile({ name: f.name, type: f.type, data: String(r.result) }); }; r.readAsDataURL(f);
  };
  const save = async () => {
    try {
      const n = num.trim() === '' ? undefined : Number(num);
      await saveRecord(vault, { id: start?.id, kind, title, date, note, file, ...(kind === 'bill' ? { amount: n } : kind === 'score' ? { value: n } : {}) });
      done();
    } catch (e) { setErr(e instanceof BadRecord ? e.message : "Couldn't save that. Try again."); }
  };
  const titleLabel = { bill: 'What the bill is for', medicine: 'Medicine name', prescription: 'Medicine name', score: 'Score name (like PHQ-9)', document: 'Name of the document' }[kind];
  return <article className="item stack" aria-label="Record details">
    <label className="stack small"><span>Type</span><select aria-label="Type" value={kind} onChange={(e) => setKind(e.target.value as RKind)}>{RKINDS.map((k) => <option key={k} value={k}>{RKIND_LABEL[k]}</option>)}</select></label>
    <label className="stack small"><span>{titleLabel}</span><input type="text" aria-label={titleLabel} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="stack small"><span>Date</span><input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
    {(kind === 'bill' || kind === 'score') && <label className="stack small"><span>{kind === 'bill' ? 'Amount' : 'Value'}</span><input type="number" aria-label={kind === 'bill' ? 'Amount' : 'Value'} value={num} onChange={(e) => setNum(e.target.value)} /></label>}
    <label className="stack small"><span>Note (optional)</span><input type="text" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} /></label>
    <label className="small">File or photo (optional) <input type="file" accept={FILE_ACCEPT} aria-label="Add a file or photo" onChange={(e) => pick(e.target.files?.[0])} /></label>
    {file && <div className="small muted">{file.name} <button type="button" className="link" onClick={() => setFile(undefined)}>Remove file</button></div>}
    {err && <div className="err small" role="alert">{err}</div>}
    <div className="row"><button className="primary" disabled={!title.trim()} onClick={() => void save()}>Save</button><button className="link" onClick={done}>Cancel</button></div>
  </article>;
}
