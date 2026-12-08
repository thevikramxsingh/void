// "Just talk to your therapist?" (F22): the user's own therapist book, the nudge, and Book a session.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { listCards, type Card } from '../lib/cards';
import { listThreads, type Thread } from '../lib/threads';
import { briefEvents, listBriefs, type Brief } from '../lib/brief';
import { briefPdf, logShare, pdfName } from '../lib/share';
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

/** "Just talk to Shriya?" Shown when the code says it may be (after a check-in, after a low spell) or when the user taps Book a session. */
export function TherapistPrompt({ vault, trigger, cause }: { vault: Vault; trigger: NudgeTrigger; cause: string }) {
  const [ev, setEv] = useState<TherapistNudge | null>(null);
  const [state, setState] = useState<'idle' | 'overthink' | 'done'>('idle');
  const [pick, setPick] = useState('');
  const [note, setNote] = useState('');
  const book = useBook(vault);
  // Loaded ahead of the click: window.open must run straight from the click, or browsers block it as a pop-up.
  const [data, setData] = useState<{ cards: Card[]; threads: Thread[]; brief?: Brief }>({ cards: [], threads: [] });
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listCards(vault), listThreads(vault), listBriefs(vault)]).then(([cards, threads, b]) => { if (live) setData({ cards, threads, brief: b[0] }); });
    load(); briefEvents.addEventListener('change', load);
    return () => { live = false; briefEvents.removeEventListener('change', load); };
  }, [vault]);
  useEffect(() => { let live = true; void therapistNudge(vault, { trigger, key: cause }).then((r) => { if (live && r.kind === 'show') setEv(r.event); }); return () => { live = false; }; }, [vault, trigger, cause]);
  if (!ev || state === 'overthink') return state === 'overthink' ? <p className="small muted" role="status">Okay. Void won't bring it up again for a week.</p> : null;
  if (state === 'done') return <section className="tray stack" aria-label="Just talk to your therapist"><div role="status">{note}</div></section>;
  const candidates = book.filter((t) => t.status !== 'past');
  const who = candidates.find((t) => t.id === pick) ?? candidates[0];
  if (!who) return <section className="tray stack" aria-label="Just talk to your therapist">
    <div>Just talk to your therapist? You haven't added one yet. Add one under Therapy, Therapists, and this becomes one click.</div>
    <div className="row"><button className="link" onClick={() => { void answerNudge(vault, ev.id, 'overthink'); setState('overthink'); }}>Not now</button></div></section>;
  const route = routeFor(who, data.brief);
  const sure = () => {
    if (route.how === 'none') { setNote(`${who.name} has no booking link, WhatsApp or email saved${who.phone ? `, only ${who.phone}. You could call.` : '. Add one under Therapy, Therapists.'}`); return; }
    if (data.brief) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([briefPdf(data.brief, { name: '', threads: false }, data.cards, data.threads)], { type: 'application/pdf' })); a.download = pdfName(data.brief);
      document.body.appendChild(a); a.click(); a.remove();
    }
    if (route.how === 'link') void navigator.clipboard?.writeText(requestText(who, data.brief)).catch(() => undefined);
    window.open(route.url, '_blank', 'noopener');
    if (data.brief) void logShare(vault, { briefId: data.brief.id, briefVersion: data.brief.version, to: who.name, how: route.how === 'link' ? 'link' : route.how, threads: false });
    void answerNudge(vault, ev.id, 'sure');
    setNote(`${route.how === 'link' ? `The booking page is open and your request is copied, ready to paste.` : `A ${route.how === 'email' ? 'email' : 'WhatsApp'} draft is open.`}${data.brief ? ` Your brief (version ${data.brief.version}) is in your downloads: attach it.` : ' You have no brief yet, so none is attached.'} You finish the booking.`);
    setState('done');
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
  useEffect(() => { let live = true; void lowSpell(vault).then((l) => { if (live) setLow(l); }); return () => { live = false; }; }, [vault]);
  return <section className="stack" aria-label="Therapists">
    <div className="row spread"><h2>Therapists</h2><button onClick={() => setTap((n) => n + 1)}>Book a session</button></div>
    {tap > 0 ? <TherapistPrompt key={tap} vault={vault} trigger="tap" cause={`tap-${Date.now()}-${tap}`} /> : low && <TherapistPrompt vault={vault} trigger="low-spell" cause={`low-${dayKey(new Date())}`} />}
    {book.length === 0 && editing === null && <p className="muted small">Your book is empty. Add a therapist you have seen or are thinking of seeing.</p>}
    {book.map((t) => <article className="item" key={t.id}><div className="row spread"><h3>{t.name}</h3><span className="small muted">{t.status}{t.mode ? ` · ${t.mode}` : ''}</span></div>
      <div className="small muted">{[t.bookingLink && 'booking link', t.whatsapp && 'WhatsApp', t.email && 'email', t.phone && 'phone'].filter(Boolean).join(' · ') || 'No contact saved yet'}</div>
      <div className="row"><button className="link" onClick={() => setEditing(t)}>Edit</button><button className="link" onClick={() => void removeTherapist(vault, t.id)}>Remove</button></div></article>)}
    {editing === null ? <div className="row"><button onClick={() => setEditing('new')}>Add a therapist</button></div> : <TherapistForm vault={vault} start={editing === 'new' ? null : editing} done={() => setEditing(null)} />}
  </section>;
}

function TherapistForm({ vault, start, done }: { vault: Vault; start: Therapist | null; done: () => void }) {
  const [f, setF] = useState({ name: start?.name ?? '', bookingLink: start?.bookingLink ?? '', whatsapp: start?.whatsapp ?? '', email: start?.email ?? '', phone: start?.phone ?? '', mode: (start?.mode ?? '') as Mode, status: (start?.status ?? 'considering') as TStatus });
  const text = (k: 'name' | 'bookingLink' | 'whatsapp' | 'email' | 'phone', label: string) => <label className="stack small"><span>{label}</span><input type="text" aria-label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <article className="item stack" aria-label="Therapist details">
    {text('name', 'Therapist name')}{text('bookingLink', 'Booking link')}{text('whatsapp', 'WhatsApp number')}{text('email', 'Email')}{text('phone', 'Phone')}
    <label className="stack small"><span>Mode</span><select aria-label="Mode" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as Mode })}><option value="">Not set</option><option>in person</option><option>online</option><option>phone</option></select></label>
    <label className="stack small"><span>Status</span><select aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as TStatus })}><option value="current">current</option><option value="considering">considering</option><option value="past">past</option></select></label>
    <div className="row"><button className="primary" disabled={!f.name.trim()} onClick={() => void saveTherapist(vault, { ...f, id: start?.id }).then(done)}>Save</button><button className="link" onClick={done}>Cancel</button></div>
  </article>;
}
