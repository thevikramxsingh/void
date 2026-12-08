import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import { cardEvents, dismissProposal, keepProposal, listCards, listProposals, mergeProposalInto, type Card, type CardEdits, type CardProposal } from '../lib/cards';
import { dismissThreadProposal, keepThreadProposal, listThreadProposals, listThreads, threadEvents, type Thread, type ThreadProposal } from '../lib/threads';
import { activityEvents, forgetActivity, listActivity, type Activity } from '../lib/activity';
import { undoActivity } from '../lib/undo';
import { Tray } from './Tray';
import { useWins, WinProposalItem } from './Wins';

/** Cards, threads and their proposals, kept fresh when a background run, a Keep or a Dismiss changes them. */
export function useBoardData(vault: Vault) {
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [threadProposals, setThreadProposals] = useState<ThreadProposal[]>([]);
  const [failed, setFailed] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => Promise.all([listProposals(vault), listCards(vault), listThreads(vault), listThreadProposals(vault)])
      .then(([p, c, t, tp]) => { if (live) { setProposals(p); setCards(c); setThreads(t); setThreadProposals(tp); } });
    const onFail = () => setFailed(true);
    const onLinkFail = () => setLinkFailed(true);
    const onChange = () => { setFailed(false); void load(); };
    const onThreads = () => { setLinkFailed(false); void load(); };
    void load();
    cardEvents.addEventListener('change', onChange); cardEvents.addEventListener('failed', onFail);
    threadEvents.addEventListener('change', onThreads); threadEvents.addEventListener('failed', onLinkFail);
    return () => {
      live = false;
      cardEvents.removeEventListener('change', onChange); cardEvents.removeEventListener('failed', onFail);
      threadEvents.removeEventListener('change', onThreads); threadEvents.removeEventListener('failed', onLinkFail);
    };
  }, [vault]);
  return { proposals, cards, threads, threadProposals, failed, linkFailed };
}

/** What Void did by itself lately, each with an Undo. */
export function Recent({ vault }: { vault: Vault }) {
  const [items, setItems] = useState<Activity[]>([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    const load = () => void listActivity(vault).then((a) => { if (live) setItems(a.slice(0, 5)); });
    load();
    activityEvents.addEventListener('change', load);
    return () => { live = false; activityEvents.removeEventListener('change', load); };
  }, [vault]);
  if (!items.length) return null;
  return <section className="tray stack" aria-label="Void did">
    <b>Void did this for you</b>
    {err && <div className="err small" role="alert">{err}</div>}
    {items.map((a) => <div key={a.id} className="row spread">
      <span className="small">{a.text}</span>
      <span className="row">
        <button onClick={() => void undoActivity(vault, a).catch(() => setErr("Void couldn't undo that. Try again."))}>Undo</button>
        <button className="link small" onClick={() => void forgetActivity(vault, a.id)}>Fine</button></span></div>)}
  </section>;
}

/** Everything that still waits for the user's yes: joining cards. Cards and threads themselves are automatic. */
export function CardTray({ vault, creds }: { vault: Vault; creds: Creds | null }) {
  const { proposals, cards, threadProposals, failed, linkFailed } = useBoardData(vault);
  const { proposals: winProposals } = useWins(vault);
  const notes = [failed && "Void couldn't look for cards this time. It will try again after your next talk.",
    linkFailed && "Void couldn't look for links between cards this time. It will try again when you open the Board."].filter(Boolean).join(' ');
  return (
    <><Recent vault={vault} />
    <Tray count={proposals.length + threadProposals.length + winProposals.length} note={notes || undefined}>
      {proposals.map((p) => <ProposalItem key={p.id} vault={vault} p={p} cards={cards} creds={creds} />)}
      {threadProposals.map((p) => <ThreadProposalItem key={p.id} vault={vault} p={p} cards={cards} />)}
      {winProposals.map((p) => <WinProposalItem key={p.id} vault={vault} p={p} />)}
    </Tray></>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function ProposalItem({ vault, p, cards, creds }: { vault: Vault; p: CardProposal; cards: Card[]; creds: Creds | null }) {
  const [edit, setEdit] = useState<CardEdits | null>(null);
  const [merging, setMerging] = useState(false);
  const [into, setInto] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const targets = p.targetIds.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
  const shown = edit ?? { title: p.title, summary: p.summary, points: p.points };
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch { setErr("Void couldn't save this. Try again."); setBusy(false); }
  };
  const label = p.kind === 'update' ? `New for your card "${targets[0]?.title ?? ''}"` : p.kind === 'merge' ? 'These cards look like one' : 'New card';

  return (
    <article className="item proposal stack" aria-label={`Proposed card: ${p.title}`}>
      <div className="small muted">{label}</div>
      {edit
        ? <div className="stack">
          <input type="text" aria-label="Card title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
          <textarea aria-label="Card summary" rows={2} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} />
          <textarea aria-label="Card main points, one per line" rows={3} value={edit.points.join('\n')} onChange={(e) => setEdit({ ...edit, points: e.target.value.split('\n') })} />
        </div>
        : <Change p={p} targets={targets} />}
      <Quotes sources={p.sources} />
      {merging && <label className="stack small"><span>Add this to which card?</span>
        <select aria-label="Card to merge into" value={into} onChange={(e) => setInto(e.target.value)}>
          <option value="">Choose a card</option>
          {cards.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select></label>}
      {err && <div className="err small" role="alert">{err}</div>}
      <div className="row">
        {merging
          ? <><button className="primary" disabled={!into || busy} onClick={() => void act(() => mergeProposalInto(vault, p, into, edit ? { ...shown, points: lines(shown.points.join('\n')) } : undefined, creds))}>Merge</button>
            <button disabled={busy} onClick={() => setMerging(false)}>Back</button></>
          : <><button className="primary" disabled={busy || !shown.title.trim()} onClick={() => void act(() => keepProposal(vault, p, edit ? { title: shown.title.trim(), summary: shown.summary.trim(), points: lines(shown.points.join('\n')) } : undefined, creds))}>Keep</button>
            {!edit && <button disabled={busy} onClick={() => setEdit({ title: p.title, summary: p.summary, points: p.points })}>Edit</button>}
            {cards.length > 0 && <button disabled={busy} onClick={() => setMerging(true)}>Merge with a card</button>}
            <button disabled={busy} onClick={() => void act(() => dismissProposal(vault, p.id))}>Dismiss</button></>}
      </div>
    </article>
  );
}

/** A proposed thread: what links the two cards, why, and the words from each card. Kept only on Keep. */
function ThreadProposalItem({ vault, p, cards }: { vault: Vault; p: ThreadProposal; cards: Card[] }) {
  const [label, setLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const title = (id: string) => cards.find((c) => c.id === id)?.title ?? 'a card';
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true); setErr('');
    try { await fn(); } catch { setErr("Void couldn't save this. Try again."); setBusy(false); }
  };
  return (
    <article className="item proposal stack" aria-label={`Proposed thread: ${p.label}`}>
      <div className="small muted">A thread between "{title(p.a)}" and "{title(p.b)}"</div>
      {label === null ? <h3>{p.label}</h3>
        : <input type="text" aria-label="Thread label" value={label} onChange={(e) => setLabel(e.target.value)} />}
      <p>{p.reason}</p>
      <ul className="quotes small muted"><li>"{p.quotes[0]}" ({title(p.a)})</li><li>"{p.quotes[1]}" ({title(p.b)})</li></ul>
      {err && <div className="err small" role="alert">{err}</div>}
      <div className="row">
        <button className="primary" disabled={busy || (label !== null && !label.trim())} onClick={() => void act(() => keepThreadProposal(vault, p, label ?? undefined))}>Keep</button>
        {label === null && <button disabled={busy} onClick={() => setLabel(p.label)}>Edit</button>}
        <button disabled={busy} onClick={() => void act(() => dismissThreadProposal(vault, p.id))}>Dismiss</button>
      </div>
    </article>
  );
}

/** A new card shows as it would be kept. An update or merge shows what changes, so the user can accept it. */
function Change({ p, targets }: { p: CardProposal; targets: Card[] }) {
  if (p.kind === 'new' || !targets.length) return <><h3>{p.title}</h3><p>{p.summary}</p>{p.points.length > 0 && <ul className="small">{p.points.map((x) => <li key={x}>{x}</li>)}</ul>}</>;
  const old = new Set(targets.flatMap((c) => c.points));
  const added = p.points.filter((x) => !old.has(x));
  return <div className="stack small change">
    {p.kind === 'merge' && <div>Joins: {targets.map((c) => `"${c.title}"`).join(' and ')}</div>}
    {targets[0].title !== p.title && <div>Title: <s>{targets[0].title}</s> → <b>{p.title}</b></div>}
    {targets[0].summary !== p.summary ? <div>Summary: <s>{targets[0].summary}</s> → {p.summary}</div> : <div>Summary stays: {p.summary}</div>}
    {added.length > 0 && <div>New points:<ul>{added.map((x) => <li key={x}>{x}</li>)}</ul></div>}
  </div>;
}

function Quotes({ sources }: { sources: CardProposal['sources'] }) {
  return <ul className="quotes small muted">{sources.map((s) => <li key={s.messageId + s.quote}>"{s.quote}"</li>)}</ul>;
}

/** "Your story so far": the newest cards, right inside Talk, so nothing needs a trip to the Board. */
export function StorySoFar({ vault }: { vault: Vault }) {
  const { cards } = useBoardData(vault);
  if (!cards.length) return null;
  return <section className="stack" aria-label="Your story so far">
    <b>Your story so far</b>
    <ul className="small">{cards.slice(0, 3).map((c) => <li key={c.id}><b>{c.title}</b>{c.summary ? `: ${c.summary}` : ''}</li>)}</ul>
  </section>;
}
