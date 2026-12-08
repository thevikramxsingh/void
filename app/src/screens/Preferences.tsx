// Therapy, then What I look for (F25): the user's preferences, set beside what their own records show.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { listTherapists, therapistEvents, type Therapist } from '../lib/therapists';
import { listSessions, sessionEvents, type SessionEntry } from '../lib/sessions';
import { compare, EMPTY_PREFS, getPrefs, prefEvents, savePrefs, type TherapyPrefs } from '../lib/preferences';

export function PreferencesSection({ vault }: { vault: Vault }) {
  const [prefs, setPrefs] = useState<TherapyPrefs>(EMPTY_PREFS);
  const [draft, setDraft] = useState<TherapyPrefs>(EMPTY_PREFS);
  const [book, setBook] = useState<Therapist[]>([]);
  const [sessions, setSessions] = useState<SessionEntry[]>([]);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([getPrefs(vault), listTherapists(vault), listSessions(vault)]).then(([p, t, s]) => { if (live) { setPrefs(p); setBook(t); setSessions(s); } });
    void getPrefs(vault).then((p) => { if (live) setDraft(p); });
    load(); for (const e of [prefEvents, therapistEvents, sessionEvents]) e.addEventListener('change', load);
    return () => { live = false; for (const e of [prefEvents, therapistEvents, sessionEvents]) e.removeEventListener('change', load); };
  }, [vault]);
  const field = (k: 'traits' | 'gender' | 'language' | 'budget', label: string) => <label className="stack small"><span>{label}</span>
    <input type="text" aria-label={label} value={draft[k]} onChange={(e) => { setSaved(false); setDraft({ ...draft, [k]: e.target.value }); }} /></label>;
  const c = compare(prefs, book, sessions);
  return <section className="stack" aria-label="What I look for">
    <h2>What I look for</h2>
    {field('traits', 'Therapist traits I want')}{field('gender', 'Therapist gender')}{field('language', 'Language')}{field('budget', 'Budget')}
    <label className="stack small"><span>In person or online</span><select aria-label="In person or online" value={draft.mode} onChange={(e) => { setSaved(false); setDraft({ ...draft, mode: e.target.value as TherapyPrefs['mode'] }); }}>
      <option value="">No preference</option><option value="in person">In person</option><option value="online">Online</option></select></label>
    <div className="row"><button onClick={() => void savePrefs(vault, draft).then(() => setSaved(true))}>Save what I look for</button>{saved && <span className="small muted" role="status">Saved.</span>}</div>
    <article className="item stack" aria-label="What your records show"><h3>What your records show</h3>
      {c.shown ? c.lines.map((l) => <p key={l} className="small">{l}</p>) : <p className="small">{c.why}</p>}
      {c.shown && <p className="small muted">This only describes your records. It doesn't say who to pick.</p>}</article>
  </section>;
}
