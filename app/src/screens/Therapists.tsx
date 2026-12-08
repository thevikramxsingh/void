// "Just talk to your therapist?" (F22): the user's own therapist book, the nudge, and Book a session.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { listCards, type Card } from '../lib/cards';
import { listThreads, type Thread } from '../lib/threads';
import { briefEvents, listBriefs, type Brief } from '../lib/brief';
import { briefPdf, logShare, pdfName } from '../lib/share';
import { listSessions, type SessionEntry } from '../lib/sessions';
import { byWhatWorked } from '../lib/preferences';
import { answerNudge, listTherapists, lowSpell, removeTherapist, requestText, routeFor, saveTherapist, therapistEvents, therapistNudge, type Mode, type NudgeTrigger, type Therapist, type TherapistNudge, type TStatus } from '../lib/therapists';

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function useBook(vault: Vault) {
  const [book, setBook] = useState<Therapist[]>([]);
  useEffect(() => {
    let live = true; const load = () => void listTherapists(vault).then((b) => { if (live) setBook(b); });
    load(); therapistEvents.addEventListener('change', load);
    return () => { live = false; therapistEvents.removeEventListener('change', load); };
  }, [vault]);
  return book;
}

type ShareData = { cards: Card[]; threads: Thread[]; brief?: Brief };
/** Loaded ahead of the click: window.open must run straight from the click, or browsers block it as a pop-up. Follows new brief versions. */
function useShareData(vault: Vault): ShareData {
  const [data, setData] = useState<ShareData>({ cards: [], threads: [] });
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listCards(vault), listThreads(vault), listBriefs(vault)]).then(([cards, threads, b]) => { if (live) setData({ cards, threads, brief: b[0] }); });
    load(); briefEvents.addEventListener('change', load);
    return () => { live = false; briefEvents.removeEventListener('change', load); };
  }, [vault]);
  return data;
}

/** Open the therapist's booking page, WhatsApp or email. With the brief, the newest version is downloaded to attach and the share is logged. Returns what to tell the user. */
function reach(vault: Vault, who: Therapist, data: ShareData, withBrief: boolean): string {
  const brief = withBrief ? data.brief : undefined;
  const route = routeFor(who, brief);
  if (route.how === 'none') return `${who.name} has no booking link, WhatsApp or email saved${who.phone ? `, only ${who.phone}. You could call.` : '. Add one with Edit.'}`;
  if (brief) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([briefPdf(brief, { name: '', threads: false }, data.cards, data.threads)], { type: 'application/pdf' })); a.download = pdfName(brief);
    document.body.appendChild(a); a.click(); a.remove();
  }
  if (route.how === 'link') void navigator.clipboard?.writeText(requestText(who, brief)).catch(() => undefined);
  window.open(route.url, '_blank', 'noopener');
  if (brief) void logShare(vault, { briefId: brief.id, briefVersion: brief.version, to: who.name, how: route.how, threads: false });
  return `${route.how === 'link' ? 'The booking page is open and your request is copied, ready to paste.' : `${route.how === 'email' ? 'An email' : 'A WhatsApp'} draft is open.`}${brief ? ` Your brief (version ${brief.version}) is in your downloads: attach it.` : withBrief ? ' You have no brief yet, so none is attached.' : ''}`;
}

/** "Just talk to Shriya?" Shown when the code says it may be (after a check-in, after a low spell) or when the user taps Book a session. */
export function TherapistPrompt({ vault, trigger, cause }: { vault: Vault; trigger: NudgeTrigger; cause: string }) {
  const [ev, setEv] = useState<TherapistNudge | null>(null);
  const [state, setState] = useState<'idle' | 'overthink' | 'done'>('idle');
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const book = useBook(vault);
  const data = useShareData(vault);
  const [sess, setSess] = useState<SessionEntry[]>([]);
  useEffect(() => { let live = true; void listSessions(vault).then((l) => { if (live) setSess(l); }); return () => { live = false; }; }, [vault]);
  useEffect(() => { let live = true; void therapistNudge(vault, { trigger, key: cause }).then((r) => { if (live && r.kind === 'show') setEv(r.event); }); return () => { live = false; }; }, [vault, trigger, cause]);
  if (!ev || state === 'overthink') return state === 'overthink' ? <p className="small muted" role="status">Okay. Void won't bring it up again for a week.</p> : null;
  if (state === 'done') return <section className="tray stack" aria-label="Just talk to your therapist"><div role="status">{note}</div></section>;
  const candidates = byWhatWorked(book, sess);
  const who = candidates.find((t) => t.id === pick) ?? candidates[0];
  if (!who) return <section className="tray stack" aria-label="Just talk to your therapist">
    <div>Just talk to your therapist? You haven't added one yet. Add one under Therapy, Therapists, and this becomes one click.</div>
    <div className="row"><button className="link" onClick={() => { void answerNudge(vault, ev.id, 'overthink'); setState('overthink'); }}>Not now</button></div></section>;
  const sure = () => {
    const said = reach(vault, who, data, true);
    if (routeFor(who, data.brief).how === 'none') { setNote(said); return; }
    void answerNudge(vault, ev.id, 'sure');
    setNote(`${said} You finish the booking.`); setState('done');
  };
  return <section className="tray stack" aria-label="Just talk to your therapist">
    <div>Just talk to {who.name}?</div>
    {candidates.length > 1 && <label className="row small"><span>Who</span><select aria-label="Who to talk to" value={who.id} onChange={(e) => setPick(e.target.value)}>{candidates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
    <div className="row"><button className="primary" onClick={sure}>Sure, why not</button>
      <button onClick={() => { void answerNudge(vault, ev.id, 'overthink'); setState('overthink'); }}>No, lemme overthink this</button></div>
  </section>;
}

/** The Therapy page's therapist section: Book a session, the low-spell nudge, and the book itself. */
export function TherapistsSection({ vault }: { vault: Vault }) {
  const book = useBook(vault);
  const [tap, setTap] = useState(0);
  const [low, setLow] = useState(false);
  const [editing, setEditing] = useState<Therapist | 'new' | null>(null);
  const data = useShareData(vault);
  const [said, setSaid] = useState('');
  useEffect(() => { let live = true; void lowSpell(vault).then((l) => { if (live) setLow(l); }); return () => { live = false; }; }, [vault]);
  return <section className="stack" aria-label="Therapists">
    <div className="row spread"><h2>Therapists</h2><button onClick={() => setTap((n) => n + 1)}>Book a session</button></div>
    {tap > 0 ? <TherapistPrompt key={tap} vault={vault} trigger="tap" cause={`tap-${Date.now()}-${tap}`} /> : low && <TherapistPrompt vault={vault} trigger="low-spell" cause={`low-${dayKey(new Date())}`} />}
    {book.length === 0 && editing === null && <p className="muted small">Your book is empty. Add a therapist you have seen or are thinking of seeing.</p>}
    {book.map((t) => <article className="item" key={t.id}><div className="row spread"><h3>{t.name}</h3><span className="small muted">{t.status}{t.mode ? ` · ${t.mode}` : ''}</span></div>
      <div className="small muted">{[t.bookingLink && 'booking link', t.whatsapp && 'WhatsApp', t.email && 'email', t.phone && 'phone'].filter(Boolean).join(' · ') || 'No contact saved yet'}</div>
      {(t.dates || t.notes) && <p className="small">{t.dates && <span className="muted">{t.dates}. </span>}{t.notes && <><span className="muted">What worked: </span>{t.notes}</>}</p>}
      <div className="row"><button className="link" onClick={() => setSaid(reach(vault, t, data, false))}>Contact again</button><button className="link" onClick={() => setSaid(reach(vault, t, data, true))}>Hand over my brief</button>
        <button className="link" onClick={() => setEditing(t)}>Edit</button><button className="link" onClick={() => void removeTherapist(vault, t.id)}>Remove</button></div></article>)}
    {said && <div className="small muted" role="status">{said}</div>}
    {editing === null ? <div className="row"><button onClick={() => setEditing('new')}>Add a therapist</button></div> : <TherapistForm vault={vault} start={editing === 'new' ? null : editing} done={() => setEditing(null)} />}
  </section>;
}

function TherapistForm({ vault, start, done }: { vault: Vault; start: Therapist | null; done: () => void }) {
  const [f, setF] = useState({ name: start?.name ?? '', bookingLink: start?.bookingLink ?? '', whatsapp: start?.whatsapp ?? '', email: start?.email ?? '', phone: start?.phone ?? '', mode: (start?.mode ?? '') as Mode, status: (start?.status ?? 'considering') as TStatus, dates: start?.dates ?? '', notes: start?.notes ?? '' });
  const text = (k: 'name' | 'bookingLink' | 'whatsapp' | 'email' | 'phone' | 'dates', label: string) => <label className="stack small"><span>{label}</span><input type="text" aria-label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <article className="item stack" aria-label="Therapist details">
    {text('name', 'Therapist name')}{text('bookingLink', 'Booking link')}{text('whatsapp', 'WhatsApp number')}{text('email', 'Email')}{text('phone', 'Phone')}{text('dates', 'When you saw them')}
    <label className="stack small"><span>What worked</span><textarea aria-label="What worked" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
    <label className="stack small"><span>Mode</span><select aria-label="Mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Mode })}><option value="">Not set</option><option>in person</option><option>online</option><option>phone</option></select></label>
    <label className="stack small"><span>Status</span><select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as TStatus })}><option value="current">current</option><option value="considering">considering</option><option value="past">past</option></select></label>
    <div className="row"><button className="primary" disabled={!f.name.trim()} onClick={() => void saveTherapist(vault, { ...f, id: start?.id }).then(done)}>Save</button><button className="link" onClick={done}>Cancel</button></div>
  </article>;
}
