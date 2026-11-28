// Therapy, then Brief (F11): generate a STAR brief, read and edit it, look through earlier versions and compare them.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import { addLine, briefEvents, compareBriefs, editLine, generateBrief, listBriefs, removeLine, SECTIONS, SECTION_TITLES, type Brief, type SectionKey } from '../lib/brief';

export function BriefView({ vault, creds }: { vault: Vault; creds: Creds | null }) {
  const [briefs, setBriefs] = useState<Brief[]>([]);
  const [shown, setShown] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => void listBriefs(vault).then((b) => { if (live) setBriefs(b); });
    load();
    briefEvents.addEventListener('change', load);
    return () => { live = false; briefEvents.removeEventListener('change', load); };
  }, [vault]);

  const cur = briefs.find((b) => b.id === shown) ?? briefs[0];
  const idx = cur ? briefs.indexOf(cur) : -1;
  const older = idx >= 0 ? briefs[idx + 1] : undefined;
  const isLatest = idx === 0;

  const generate = async () => {
    if (!creds) { setErr('Add your AI key in Settings first.'); return; }
    setBusy(true); setErr('');
    try { const b = await generateBrief(vault, creds); setShown(b.id); setCompare(false); }
    catch (e) { setErr(e instanceof Error ? e.message : "Void couldn't write the brief right now. Try again."); }
    setBusy(false);
  };

  return (
    <section className="stack" aria-label="Brief">
      <div className="row spread">
        <h2>Brief</h2>
        <button className="primary" disabled={busy} onClick={() => void generate()}>{busy ? 'Writing…' : cur ? 'Write a new version' : 'Generate brief'}</button>
      </div>
      {err && <div className="err small" role="alert">{err}</div>}
      {!cur && !busy && <p className="muted">A short summary a new therapist can read in five minutes, written from your cards. You can change or remove anything before it goes anywhere.</p>}
      {briefs.length > 1 && <div className="row small" aria-label="Versions">
        <span className="muted">Versions:</span>
        {briefs.map((b) => <button key={b.id} className="link" aria-current={b.id === cur?.id ? 'true' : undefined} onClick={() => { setShown(b.id); setCompare(false); }}>v{b.version}</button>)}
      </div>}
      {cur && <>
        <div className="row spread small muted">
          <span>Version {cur.version}, {new Date(cur.createdAt).toLocaleDateString()}. Sections you edit are kept when you write a new version.</span>
          {older && <button className="link" onClick={() => setCompare(!compare)}>{compare ? 'Hide changes' : `What changed since v${older.version}`}</button>}
        </div>
        {compare && older && <Changes older={older} newer={cur} />}
        {SECTIONS.map((k) => <Section key={k} vault={vault} brief={cur} k={k} editable={isLatest} />)}
        {!isLatest && <p className="small muted">This is an older version. Open the newest one to change it.</p>}
      </>}
    </section>
  );
}

function Changes({ older, newer }: { older: Brief; newer: Brief }) {
  const d = compareBriefs(older, newer);
  const any = SECTIONS.some((k) => d[k].added.length || d[k].gone.length);
  return <div className="item stack small" aria-label="Changes between versions">
    {!any && <div>Nothing changed.</div>}
    {SECTIONS.filter((k) => d[k].added.length || d[k].gone.length).map((k) => <div key={k}>
      <b>{SECTION_TITLES[k]}</b>
      <ul>{d[k].added.map((t) => <li key={'a' + t}>New: {t}</li>)}{d[k].gone.map((t) => <li key={'g' + t}><s>{t}</s></li>)}</ul>
    </div>)}
  </div>;
}

function Section({ vault, brief, k, editable }: { vault: Vault; brief: Brief; k: SectionKey; editable: boolean }) {
  const s = brief.sections[k];
  const [adding, setAdding] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  if (!s.items.length && !editable) return null;
  return <article className="item stack" aria-label={SECTION_TITLES[k]}>
    <h3>{SECTION_TITLES[k]}{s.edited && <span className="small muted"> (edited by you)</span>}</h3>
    {s.items.map((i) => <div key={i.id} className="row spread">
      {editing?.id === i.id
        ? <><textarea aria-label="Edit this line" rows={2} value={editing.text} onChange={(e) => setEditing({ id: i.id, text: e.target.value })} />
          <span className="row"><button onClick={() => { void editLine(brief, k, i.id, editing.text, vault); setEditing(null); }}>Save</button>
            <button className="link small" onClick={() => setEditing(null)}>Cancel</button></span></>
        : <><span>{i.text}{i.quote && <span className="small muted"> "{i.quote}"</span>}</span>
          {editable && <span className="row"><button className="link small" onClick={() => setEditing({ id: i.id, text: i.text })}>Edit</button>
            <button className="link small" onClick={() => void removeLine(brief, k, i.id, vault)}>Remove</button></span>}</>}
    </div>)}
    {editable && <div className="row">
      <input type="text" aria-label={`Add a line to ${SECTION_TITLES[k]}`} placeholder="Add a line of your own" value={adding} onChange={(e) => setAdding(e.target.value)} />
      <button disabled={!adding.trim()} onClick={() => { void addLine(brief, k, adding, vault); setAdding(''); }}>Add</button>
    </div>}
  </article>;
}
