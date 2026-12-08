// In Talk: when a message sounds like a formative moment, offer to save it to an episode (F14). One tap drafts it from the user's own words.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import { listChapters, listEpisodes, type Chapter, type Episode } from '../lib/chapters';
import { draftMoment, listMoments, momentEvents, type Moment } from '../lib/moments';

interface Dismissed { id: string }

export function MomentNudge({ vault, creds, messageId }: { vault: Vault; creds: Creds | null; messageId: string }) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [saved, setSaved] = useState<Moment | null>(null);
  const [done, setDone] = useState(true);       // hidden until we know it was not dealt with
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    void Promise.all([listChapters(vault), listEpisodes(vault), listMoments(vault), vault.get<Dismissed>('momentNudges', messageId)]).then(([c, e, m, d]) => {
      if (!live) return;
      setChapters(c); setEpisodes(e); setPick((p) => p || e[0]?.id || '');
      setDone(!!d || m.some((x) => x.sources.some((s) => s.messageId === messageId)));
    });
    return () => { live = false; };
  }, [vault, messageId]);
  useEffect(() => {
    const h = () => void listMoments(vault).then((m) => { if (m.some((x) => x.sources.some((s) => s.messageId === messageId))) setDone(true); });
    momentEvents.addEventListener('change', h);
    return () => momentEvents.removeEventListener('change', h);
  }, [vault, messageId]);

  if (saved) return <div className="notice small" role="status">Saved "{saved.title}". You can correct it in Chapters.</div>;
  if (done || !creds || !episodes.length) return null;
  const name = (e: Episode) => `${chapters.find((c) => c.id === e.chapterId)?.name ?? ''}, ${e.name}`;
  const save = async () => {
    setBusy(true); setErr('');
    try { setSaved(await draftMoment(vault, creds, messageId, pick)); } catch (e) { setErr(e instanceof Error ? e.message : "Void couldn't save this right now."); }
    setBusy(false);
  };
  return (
    <div className="notice stack small" aria-label="Save as a moment">
      <span>This sounds like an important moment. Save it?</span>
      <div className="row">
        <select aria-label="Episode to save it in" value={pick} onChange={(e) => setPick(e.target.value)}>{episodes.map((e) => <option key={e.id} value={e.id}>{name(e)}</option>)}</select>
        <button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button>
        <button className="link small" disabled={busy} onClick={() => { void vault.put<Dismissed>('momentNudges', messageId, { id: messageId }); setDone(true); }}>Not now</button>
      </div>
      {err && <div className="err" role="alert">{err}</div>}
    </div>
  );
}
