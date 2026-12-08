// Therapy, then Sessions (F23): the timeline of therapy, the why-questions, and the trends in plain words.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { listTherapists, therapistEvents, type Therapist } from '../lib/therapists';
import { BadDate, formatWhen, gapWords, KIND_LABEL, KINDS, listSessions, QUESTIONS, removeSession, saveSession, sessionEvents, trends, type Kind, type SessionEntry } from '../lib/sessions';

export function SessionsSection({ vault }: { vault: Vault }) {
  const [list, setList] = useState<SessionEntry[]>([]);
  const [adding, setAdding] = useState<SessionEntry | 'new' | null>(null);
  useEffect(() => {
    let live = true; const load = () => void listSessions(vault).then((l) => { if (live) setList(l); });
    load(); sessionEvents.addEventListener('change', load);
    return () => { live = false; sessionEvents.removeEventListener('change', load); };
  }, [vault]);
  const [book, setBook] = useState<Therapist[]>([]);
  useEffect(() => { let live = true; const load = () => void listTherapists(vault).then((b) => { if (live) setBook(b); }); load(); therapistEvents.addEventListener('change', load); return () => { live = false; therapistEvents.removeEventListener('change', load); }; }, [vault]);
  const lines = trends(list);
  return <section className="stack" aria-label="Sessions">
    <div className="row spread"><h2>Sessions</h2>{adding === null && <button onClick={() => setAdding('new')}>Add to my timeline</button>}</div>
    {list.length === 0 && adding === null && <p className="muted small">Add your first session, and any skips, breaks or times you came back. Dates can be approximate.</p>}
    {adding !== null && <SessionForm vault={vault} book={book} start={adding === 'new' ? null : adding} done={() => setAdding(null)} />}
    <ol className="stack" aria-label="Timeline" style={{ listStyle: 'none', padding: 0 }}>
      {list.map((e, i) => <li key={e.id} className="stack">
        {i > 0 && gapWords(list[i - 1], e) && <div className="small muted" aria-label="Gap">{gapWords(list[i - 1], e)}</div>}
        <article className="item">
          <div className="row spread"><h3>{KIND_LABEL[e.kind]}</h3><span className="small muted">{formatWhen(e.when)}{e.therapistId && book.find((t) => t.id === e.therapistId) ? `, with ${book.find((t) => t.id === e.therapistId)!.name}` : ''}</span></div>
          {e.why && <p className="small"><span className="muted">{QUESTIONS[e.kind]?.why} </span>{e.why}</p>}
          {e.helped && <p className="small"><span className="muted">{QUESTIONS[e.kind]?.helped} </span>{e.helped}</p>}
          <div className="row"><button className="link" onClick={() => setAdding(e)}>Edit</button><button className="link" onClick={() => void removeSession(vault, e.id)}>Remove</button></div>
        </article></li>)}
    </ol>
    {lines.length > 0 && <article className="item stack" aria-label="Trends"><h3>Patterns so far</h3>{lines.map((l) => <p key={l} className="small">{l}</p>)}
      <p className="small muted">These only describe what you logged. They don't explain it.</p></article>}
  </section>;
}

function SessionForm({ vault, book, start, done }: { vault: Vault; book: Therapist[]; start: SessionEntry | null; done: () => void }) {
  const [kind, setKind] = useState<Kind>(start?.kind ?? 'attended');
  const [when, setWhen] = useState(start?.when ?? '');
  const [why, setWhy] = useState(start?.why ?? '');
  const [helped, setHelped] = useState(start?.helped ?? '');
  const [who, setWho] = useState(start?.therapistId ?? '');
  const [err, setErr] = useState('');
  const q = QUESTIONS[kind];
  const save = async () => {
    try { await saveSession(vault, { id: start?.id, kind, when, why, helped, therapistId: who }); done(); }
    catch (e) { setErr(e instanceof BadDate ? e.message : "Couldn't save that. Try again."); }
  };
  return <article className="item stack" aria-label="Session details">
    <label className="stack small"><span>What happened</span><select aria-label="What happened" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select></label>
    <label className="stack small"><span>When (a date, or just the month)</span><input type="text" aria-label="When" placeholder="2024-03-14 or March 2024" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
    {book.length > 0 && ['first', 'attended', 'skipped', 'cancelled'].includes(kind) && <label className="stack small"><span>With which therapist</span><select aria-label="With which therapist" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Not set</option>{book.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    {q && <label className="stack small"><span>{q.why}</span><textarea aria-label={q.why} value={why} onChange={(e) => setWhy(e.target.value)} /></label>}
    {q?.helped && <label className="stack small"><span>{q.helped}</span><textarea aria-label={q.helped} value={helped} onChange={(e) => setHelped(e.target.value)} /></label>}
    {err && <div className="err small" role="alert">{err}</div>}
    <div className="row"><button className="primary" disabled={!when.trim()} onClick={() => void save()}>Save</button><button className="link" onClick={done}>Cancel</button></div>
  </article>;
}
