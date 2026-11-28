import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Message } from '../lib/types';
import { cardEvents, dismissProposal, keepProposal, listCards, listProposals, mergeProposalInto, type Card, type CardEdits, type CardProposal } from '../lib/cards';
import { Tray } from './Tray';

/** Proposals and cards, kept fresh when a background card run, a Keep or a Dismiss changes them. */
function useCards(vault: Vault) {
  const [proposals, setProposals] = useState<CardProposal[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => Promise.all([listProposals(vault), listCards(vault)]).then(([p, c]) => { if (live) { setProposals(p); setCards(c); } });
    const onFail = () => setFailed(true);
    const onChange = () => { setFailed(false); void load(); };
    void load();
    cardEvents.addEventListener('change', onChange); cardEvents.addEventListener('failed', onFail);
    return () => { live = false; cardEvents.removeEventListener('change', onChange); cardEvents.removeEventListener('failed', onFail); };
  }, [vault]);
  return { proposals, cards, failed };
}

export function CardTray({ vault }: { vault: Vault }) {
  const { proposals, cards, failed } = useCards(vault);
  return (
    <Tray count={proposals.length} note={failed ? "Void couldn't look for cards this time. It will try again after your next talk." : undefined}>
      {proposals.map((p) => <ProposalItem key={p.id} vault={vault} p={p} cards={cards} />)}
    </Tray>
  );
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function ProposalItem({ vault, p, cards }: { vault: Vault; p: CardProposal; cards: Card[] }) {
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
          ? <><button className="primary" disabled={!into || busy} onClick={() => void act(() => mergeProposalInto(vault, p, into, edit ? { ...shown, points: lines(shown.points.join('\n')) } : undefined))}>Merge</button>
            <button disabled={busy} onClick={() => setMerging(false)}>Back</button></>
          : <><button className="primary" disabled={busy || !shown.title.trim()} onClick={() => void act(() => keepProposal(vault, p, edit ? { title: shown.title.trim(), summary: shown.summary.trim(), points: lines(shown.points.join('\n')) } : undefined))}>Keep</button>
            {!edit && <button disabled={busy} onClick={() => setEdit({ title: p.title, summary: p.summary, points: p.points })}>Edit</button>}
            {cards.length > 0 && <button disabled={busy} onClick={() => setMerging(true)}>Merge with a card</button>}
            <button disabled={busy} onClick={() => void act(() => dismissProposal(vault, p.id))}>Dismiss</button></>}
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

/** Board for now: the kept cards, each with its whole story and a link back to every message it came from. The threads board (F10) builds on this. */
export function Board({ vault, onOpenMessage }: { vault: Vault; onOpenMessage: (id: string) => void }) {
  const { cards } = useCards(vault);
  const [msgs, setMsgs] = useState<Map<string, Message>>(new Map());
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { vault.list<Message>('messages').then((all) => setMsgs(new Map(all.map((m) => [m.id, m])))); }, [vault, cards]);

  return (
    <div className="stack">
      <h1>Board</h1>
      <CardTray vault={vault} />
      {!cards.length && <p className="muted">Your cards will show up here. After you talk, Void suggests cards, and you choose which to keep.</p>}
      {cards.map((c) => (
        <article key={c.id} className="item stack" aria-label={`Card: ${c.title}`}>
          <h3>{c.title}</h3>
          <p>{c.summary}</p>
          {c.points.length > 0 && <ul className="small">{c.points.map((x) => <li key={x}>{x}</li>)}</ul>}
          {[...c.tags.people, ...c.tags.feelings, ...c.tags.places].length > 0 &&
            <div className="small muted">{[...c.tags.people, ...c.tags.feelings, ...c.tags.places].join(' · ')}</div>}
          <button className="link small" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? 'Hide the whole story' : 'The whole story'}</button>
          {open === c.id && <ol className="story stack">
            {[...new Set(c.sources.map((s) => s.messageId))].map((id) => {
              const m = msgs.get(id);
              return <li key={id}>
                {m ? <><div className="small muted">{m.day}{m.source !== 'typed' ? ' · voice note' : ''}</div><p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>
                  <button className="link small" onClick={() => onOpenMessage(id)}>Go to this message</button></>
                  : <p className="small muted">This message is no longer here.</p>}
              </li>;
            })}
          </ol>}
        </article>
      ))}
    </div>
  );
}
