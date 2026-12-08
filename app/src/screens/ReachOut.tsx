// The 8-minute nudge (F20): one calm card with "Do it" and "Me strong", and the "I'm low" button.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { whatsappUrl } from '../lib/people';
import { doIt, meStrong, offer8, type Offer, type Trigger } from '../lib/nudge';
import { addFeeling } from '../lib/feeling';

/** Asks for the nudge once when it appears, and shows it only if the limits allow (or the user asked). */
export function ReachOut({ vault, trigger, causeKey, onDone, goSettings }: { vault: Vault; trigger: Trigger; causeKey: string; onDone?: () => void; goSettings?: () => void }) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const [state, setState] = useState<'open' | 'sent' | 'copied' | 'strong' | 'failed'>('open');
  const [note, setNote] = useState('');
  useEffect(() => { let live = true; void offer8(vault, { trigger, key: causeKey }).then((o) => { if (live) setOffer(o); }); return () => { live = false; }; }, [vault, trigger, causeKey]);
  if (!offer || offer.kind === 'held') return null;
  if (offer.kind === 'no-person') return (
    <section className="tray stack" aria-label="Reach out">
      <div>{offer.text}</div>
      <div className="row">{goSettings && <button className="primary" onClick={goSettings}>Add someone</button>}<button className="link" onClick={onDone}>Not now</button></div>
    </section>
  );
  const { event, person } = offer;
  const url = whatsappUrl(person);
  const copy = async () => {
    try {
      const r = await doIt(vault, event.id);
      if (r.action !== 'copy') return;
      try { await navigator.clipboard.writeText(r.text); setNote(`${r.note} The message is on your clipboard.`); setState('copied'); }
      catch { setNote(`${r.note} Your browser would not copy it, so here it is: "${r.text}"`); setState('failed'); }
    } catch (e) { setNote(e instanceof Error ? e.message : "Void couldn't do that. Try again."); setState('failed'); }
  };
  return (
    <section className="tray stack" aria-label="Reach out">
      {state === 'open' && <>
        <div>{offer.text}</div>
        <div className="row">
          {url
            ? <a className="btn primary" href={url} target="_blank" rel="noreferrer noopener" onClick={() => { void doIt(vault, event.id).catch(() => setNote("Void couldn't log that. WhatsApp should still have opened.")); setState('sent'); }}>Do it</a>
            : <button className="primary" onClick={() => void copy()}>Do it</button>}
          <button onClick={() => { void meStrong(vault, event.id); setState('strong'); onDone?.(); }}>Me strong</button>
        </div>
        {!url && <div className="small muted">There's no number saved for {person.name}, so Do it copies the message.</div>}
      </>}
      {state === 'sent' && <div role="status">WhatsApp should open with the message written. Press Send there. If nothing opened, your browser blocked it: <a href={url ?? '#'} target="_blank" rel="noreferrer noopener">open WhatsApp</a>, or copy: "{person.message}"</div>}
      {(state === 'copied' || state === 'failed') && <div role={state === 'failed' ? 'alert' : 'status'}>{note}</div>}
      {note && state === 'sent' && <div className="err small" role="alert">{note}</div>}
    </section>
  );
}

/** Feel better: "I'm low", and a one-click feeling row. A low feeling brings up the nudge. */
export function FeelingRow({ vault, goSettings }: { vault: Vault; goSettings?: () => void }) {
  const [cause, setCause] = useState<{ trigger: Trigger; key: string } | null>(null);
  const [logged, setLogged] = useState<number | null>(null);
  return (
    <section className="stack" aria-label="How are you">
      <div className="row" role="group" aria-label="How are you feeling right now? 1 is low, 5 is good">
        <span className="habit-name">Right now</span>
        {[1, 2, 3, 4, 5].map((n) => <button key={n} aria-pressed={logged === n} aria-label={`Feeling ${n} out of 5`} onClick={() => void addFeeling(vault, n, '').then(({ log, trigger }) => { setLogged(n); setCause(trigger ? { trigger: 'feeling', key: log.id } : null); })}>{n}</button>)}
        <span className="small muted">1 is low, 5 is good</span>
        <button className="link" onClick={() => setCause({ trigger: 'tap', key: `tap-${Date.now()}` })}>I'm low</button>
      </div>
      {cause && <ReachOut key={cause.key} vault={vault} trigger={cause.trigger} causeKey={cause.key} goSettings={goSettings} onDone={() => setCause(null)} />}
    </section>
  );
}
