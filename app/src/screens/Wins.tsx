// Wins (F18): add your own, confirm the ones Void spots in chat, and the calm card that shows one past win when you are overwhelmed.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import { addWin, dismissWin, flashFor, flashText, keepWin, listWinProposals, listWins, removeWin, winEvents, type Win, type WinProposal } from '../lib/wins';

export function useWins(vault: Vault) {
  const [wins, setWins] = useState<Win[]>([]);
  const [proposals, setProposals] = useState<WinProposal[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listWins(vault), listWinProposals(vault)]).then(([w, p]) => { if (live) { setWins(w); setProposals(p); } });
    load();
    winEvents.addEventListener('change', load);
    return () => { live = false; winEvents.removeEventListener('change', load); };
  }, [vault]);
  return { wins, proposals };
}

/** A win Void spotted in chat, with the user's own words. Nothing is a win until Keep. */
export function WinProposalItem({ vault, p }: { vault: Vault; p: WinProposal }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <article className="item proposal stack" aria-label={`Proposed win: ${p.text}`}>
      <div className="small muted">A win you may want to remember</div>
      {text === null ? <h3>{p.text}</h3> : <input type="text" aria-label="Win" value={text} onChange={(e) => setText(e.target.value)} />}
      <p className="small muted">You said: "{p.quote}"</p>
      <div className="row">
        <button className="primary" disabled={text !== null && !text.trim()} onClick={() => void keepWin(vault, p, text ?? undefined)}>Keep</button>
        {text === null && <button onClick={() => setText(p.text)}>Edit</button>}
        <button onClick={() => void dismissWin(vault, p.id)}>Dismiss</button>
      </div>
    </article>
  );
}

/** One past win on a calm card, for the message that made the user overwhelmed. */
export function WinFlash({ vault, messageId }: { vault: Vault; messageId: string }) {
  const [win, setWin] = useState<Win | null>(null);
  useEffect(() => { let live = true; void flashFor(vault, messageId).then((w) => { if (live) setWin(w); }); return () => { live = false; }; }, [vault, messageId]);
  if (!win) return null;
  return <section className="tray" aria-label="A win to remember"><span>{flashText(win)}</span></section>;
}

export function WinsSection({ vault }: { vault: Vault }) {
  const { wins, proposals } = useWins(vault);
  const [text, setText] = useState('');
  return (
    <section className="stack" aria-label="Wins">
      <h2>Wins</h2>
      {proposals.map((p) => <WinProposalItem key={p.id} vault={vault} p={p} />)}
      <form className="row" onSubmit={(e) => { e.preventDefault(); void addWin(vault, text).then(() => setText('')); }}>
        <input type="text" aria-label="Add a win" placeholder="Something you got through, like “Called Mom”" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={!text.trim()}>Add win</button>
      </form>
      {!wins.length && <p className="muted">Wins you add or confirm are kept here. When things feel like too much, Void can remind you of one.</p>}
      <ul className="small">{wins.map((w) => <li key={w.id}>{new Date(w.date).toLocaleDateString()}: {w.text}{' '}
        <button className="link small" onClick={() => void removeWin(vault, w.id)}>Remove</button></li>)}</ul>
    </section>
  );
}
