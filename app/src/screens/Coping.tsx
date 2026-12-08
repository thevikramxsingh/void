// "This helped last time" (F17): one suggestion from the user's own steps, the question for a new user, and "How do you feel now?".
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { APP_OPENED, addToldStep, copingEvents, followUpsDue, listSteps, rateStep, STEP_TYPES, suggestStep, tryStep, TYPE_LABELS, type CopingStep, type StepType, type Suggestion } from '../lib/coping';

/** Re-reads when any step changes. */
function useSteps(vault: Vault) {
  const [steps, setSteps] = useState<CopingStep[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void listSteps(vault).then((s) => { if (live) setSteps(s); });
    load();
    copingEvents.addEventListener('change', load);
    return () => { live = false; copingEvents.removeEventListener('change', load); };
  }, [vault]);
  return steps;
}

export function AskWhatHelps({ vault, onSaved, title = 'What usually helps you?' }: { vault: Vault; onSaved?: () => void; title?: string }) {
  const [type, setType] = useState<StepType>('walk');
  const [detail, setDetail] = useState('');
  return (
    <form className="stack" aria-label="What helps" onSubmit={(e) => { e.preventDefault(); void addToldStep(vault, { type, detail }).then(() => { setDetail(''); onSaved?.(); }); }}>
      <b>{title}</b>
      <div className="row">
        <select aria-label="What kind of thing" value={type} onChange={(e) => setType(e.target.value as StepType)}>
          {STEP_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}</select>
        <input type="text" aria-label="Say more (optional)" placeholder={type === 'friend' ? 'Who?' : 'Say more (optional)'} value={detail} onChange={(e) => setDetail(e.target.value)} />
        <button className="primary" type="submit">Save</button>
      </div>
    </form>
  );
}

/** The calm card: one thing that helped, or the question when there is nothing yet. */
export function HelpCard({ vault, onClose }: { vault: Vault; onClose?: () => void }) {
  const steps = useSteps(vault);
  const [s, setS] = useState<Suggestion | null | undefined>(undefined);
  const [started, setStarted] = useState(false);
  useEffect(() => { let live = true; void suggestStep(vault).then((x) => { if (live) setS(x); }); return () => { live = false; }; }, [vault, steps]);
  if (s === undefined) return null;
  return (
    <section className="tray stack" aria-label="This helped last time">
      {started ? <div role="status">Okay. I'll ask how you feel in a little while.</div>
        : s ? <>
          <div>{s.text}</div>
          <div className="row">
            <button className="primary" onClick={() => void tryStep(vault, { type: s.step.type, detail: s.step.detail }).then(() => setStarted(true))}>I'll try it</button>
            {onClose && <button className="link" onClick={onClose}>Not now</button>}
          </div></>
        : <><AskWhatHelps vault={vault} />{onClose && <button className="link small" onClick={onClose}>Not now</button>}</>}
    </section>
  );
}

/** "How do you feel now?" for steps tried: after 30 minutes, or when the user comes back. */
export function FollowUps({ vault }: { vault: Vault }) {
  const steps = useSteps(vault);
  const [due, setDue] = useState<CopingStep[]>([]);
  useEffect(() => {
    let live = true;
    const check = () => void followUpsDue(vault, new Date(), APP_OPENED).then((d) => { if (live) setDue(d); });
    check();
    const id = setInterval(check, 30_000);
    return () => { live = false; clearInterval(id); };
  }, [vault, steps]);
  return <>{due.map((s) => <Rate key={s.id} vault={vault} step={s} />)}</>;
}

function Rate({ vault, step }: { vault: Vault; step: CopingStep }) {
  const [note, setNote] = useState('');
  const name = step.detail ? `${TYPE_LABELS[step.type]}: ${step.detail}` : TYPE_LABELS[step.type];
  return (
    <section className="tray stack" aria-label={step.kind === 'reach-out' ? 'How did that go' : 'How do you feel now'}>
      <b>{step.kind === 'reach-out' ? 'How did that go?' : 'How do you feel now?'}</b>
      <span className="small muted">After: {name}</span>
      <div className="row" role="group" aria-label="1 is worse, 5 is much lighter">
        {[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => void rateStep(vault, step.id, n, note)} aria-label={`Rate ${n} out of 5`}>{n}</button>)}
      </div>
      <input type="text" aria-label="A note (optional)" placeholder="A note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <span className="small muted">1 is worse, 5 is much lighter.</span>
    </section>
  );
}

/** Feel better, first part: the bad-moment button and what has helped so far. */
export function FeelBetterCoping({ vault }: { vault: Vault }) {
  const steps = useSteps(vault);
  const [open, setOpen] = useState(false);
  const done = steps.filter((s) => s.feltAfter !== undefined).slice(-8).reverse();
  return (
    <section className="stack" aria-label="What helps">
      <FollowUps vault={vault} />
      <div className="row"><button className="primary" onClick={() => setOpen(!open)}>I'm having a bad moment</button></div>
      {open && <HelpCard vault={vault} onClose={() => setOpen(false)} />}
      <h2>What has helped</h2>
      {!steps.length && <p className="muted">Nothing yet. When you try something, Void asks how you felt after, and learns what works for you.</p>}
      {steps.filter((s) => !s.usedAt).map((s) => <div key={s.id} className="small">{TYPE_LABELS[s.type]}{s.detail ? `: ${s.detail}` : ''} <span className="muted">(you said it helps)</span></div>)}
      {done.map((s) => <div key={s.id} className="small">{TYPE_LABELS[s.type]}{s.detail ? `: ${s.detail}` : ''}, {new Date(s.usedAt!).toLocaleDateString()}: {s.feltAfter} out of 5{s.note ? `. "${s.note}"` : ''}</div>)}
      <details><summary className="small">Add something that helps</summary><AskWhatHelps vault={vault} title="Something that helps you" /></details>
    </section>
  );
}
