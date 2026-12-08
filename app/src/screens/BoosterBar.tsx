// A check-in after time away (F21): the finish button, and the offer of a new brief version afterwards.
import { useState } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import type { Message } from '../lib/types';
import { closeBooster, type Booster } from '../lib/boosters';
import { generateBrief } from '../lib/brief';
import { TherapistPrompt } from './Therapists';

export function BoosterBar({ vault, creds, booster, canFinish, onMessage, onClosed }: { vault: Vault; creds: Creds; booster: Booster; canFinish: boolean; onMessage: (m: Message) => void; onClosed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [finished, setFinished] = useState(false);
  const [offer, setOffer] = useState<'none' | 'ask' | 'writing' | 'done'>('none');
  const finish = async () => {
    setBusy(true); setErr('');
    try { const r = await closeBooster(vault, creds, booster.topic); onMessage(r.message); setFinished(true); onClosed(); setOffer(r.proposeBrief ? 'ask' : 'none'); }
    catch (e) { setErr(e instanceof Error ? e.message : "Void couldn't finish this right now. Try again."); }
    setBusy(false);
  };
  const writeBrief = async () => {
    setOffer('writing'); setErr('');
    try { await generateBrief(vault, creds); setOffer('done'); }
    catch (e) { setErr(e instanceof Error ? e.message : "Void couldn't write the brief right now."); setOffer('ask'); }
  };
  if (booster.status === 'closed' && offer === 'none') return finished ? <TherapistPrompt vault={vault} trigger="booster" cause={`booster-${booster.topic}`} /> : null;
  return (
    <section className="tray stack" aria-label="Check-in">
      {booster.status === 'open' && <div className="row spread"><span className="small">This is a check-in after some time away.</span>
        <button disabled={!canFinish || busy} onClick={() => void finish()} title={canFinish ? undefined : 'Say a little first'}>{busy ? 'Thinking…' : 'Finish this check-in'}</button></div>}
      {offer === 'ask' && <div className="stack"><span>Write a new version of your brief with what changed?</span>
        <div className="row"><button className="primary" onClick={() => void writeBrief()}>Write it</button><button className="link" onClick={() => setOffer('none')}>Not now</button></div></div>}
      {offer === 'writing' && <div role="status">Writing the new version…</div>}
      {offer === 'done' && <div role="status">The new version is in Therapy, under Brief.</div>}
      {err && <div className="err small" role="alert">{err}</div>}
      {finished && booster.status === 'closed' && <TherapistPrompt vault={vault} trigger="booster" cause={`booster-${booster.topic}`} />}
    </section>
  );
}
