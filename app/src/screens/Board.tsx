// The Board (F10): cards as pinned notes, threads as labelled lines. Zoom, pan, drag a note to move it,
// drag from a note's pin to another note to draw your own thread (no AI). Filters and a list view.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import type { Message } from '../lib/types';
import { deleteCard, updateCard, type Card } from '../lib/cards';
import { drawThread, linkPending, loadLayout, NOTE_H, NOTE_W, placeCards, removeThread, renameThread, saveLayout, type Layout, type Thread } from '../lib/threads';
import { readPref, writePref } from '../lib/prefs';
import { CardTray, useBoardData } from './Cards';
import { chapterEvents, listChapters, listEpisodes, type Chapter, type Episode } from '../lib/chapters';

type Pos = { x: number; y: number };
type Sel = { kind: 'card' | 'thread'; id: string } | null;
interface Filter { person: string; feeling: string; chapter?: Set<string> }  // chapter: the ids of the cards in it, when one is picked

const matches = (c: Card, f: Filter) =>
  (!f.person || c.tags.people.includes(f.person)) && (!f.feeling || c.tags.feelings.includes(f.feeling)) && (!f.chapter || f.chapter.has(c.id));
const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b));

export function Board({ vault, creds, onOpenMessage }: { vault: Vault; creds: Creds | null; onOpenMessage: (id: string) => void }) {
  const { cards, threads } = useBoardData(vault);
  const [view, setView] = useState<'board' | 'list'>(readPref('void.boardView') === 'list' ? 'list' : 'board');
  const [picked, setFilter] = useState<Filter>({ person: '', feeling: '' });
  const [chapterId, setChapterId] = useState('');
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listChapters(vault), listEpisodes(vault)]).then(([c, e]) => { if (live) { setChapters(c); setEpisodes(e); } });
    load();
    chapterEvents.addEventListener('change', load);
    return () => { live = false; chapterEvents.removeEventListener('change', load); };
  }, [vault]);
  const chapterCards = chapterId ? new Set(episodes.filter((e) => e.chapterId === chapterId).flatMap((e) => e.cardIds)) : undefined;
  const filter: Filter = { ...picked, chapter: chapterCards };
  const [sel, setSel] = useState<Sel>(null);
  const [linking, setLinking] = useState<{ a: string; b: string } | null>(null);

  // Cards kept while the thread job could not run get their run now.
  const credsKey = creds ? `${creds.provider}:${creds.apiKey}` : '';
  useEffect(() => { if (creds) linkPending(vault, creds).catch(() => { /* linkCard already told the tray; the failed card and the ones after it stay pending for the next open */ }); }, [vault, credsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const people = uniq(cards.flatMap((c) => c.tags.people));
  const feelings = uniq(cards.flatMap((c) => c.tags.feelings));
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const shownThreads = threads.filter((t) => byId.has(t.a) && byId.has(t.b));
  const pick = (v: 'board' | 'list') => { setView(v); writePref('void.boardView', v); };

  return (
    <div className="stack boardscreen">
      <h1>Board</h1>
      <CardTray vault={vault} creds={creds} />
      {!cards.length && <p className="muted">Your cards will show up here. After you talk, Void makes cards for you and links the ones that share something. You can edit, delete or undo any of it.</p>}
      {cards.length > 0 && <>
        <div className="row toolbar" role="toolbar" aria-label="Board options">
          <div className="seg" role="group" aria-label="View">
            <button aria-pressed={view === 'board'} onClick={() => pick('board')}>Board</button>
            <button aria-pressed={view === 'list'} onClick={() => pick('list')}>List</button>
          </div>
          <select aria-label="Filter by person" value={picked.person} onChange={(e) => setFilter({ ...picked, person: e.target.value })}>
            <option value="">Everyone</option>{people.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="Filter by feeling" value={picked.feeling} onChange={(e) => setFilter({ ...picked, feeling: e.target.value })}>
            <option value="">Every feeling</option>{feelings.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label="Filter by chapter" value={chapterId} onChange={(e) => setChapterId(e.target.value)} disabled={!chapters.length} title={chapters.length ? undefined : 'Chapters show here once you keep some'}>
            <option value="">{chapters.length ? 'Every chapter' : 'No chapters yet'}</option>{chapters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        {view === 'board'
          ? <Canvas vault={vault} cards={cards} threads={shownThreads} filter={filter} sel={sel} onSelect={setSel} onLink={(a, b) => setLinking({ a, b })} />
          : <ListView cards={cards} threads={shownThreads} filter={filter} onSelect={setSel} onLink={(a, b) => setLinking({ a, b })} />}
        {linking && <LinkForm vault={vault} a={byId.get(linking.a)} b={byId.get(linking.b)} onDone={() => setLinking(null)} />}
        {sel?.kind === 'thread' && <ThreadPanel vault={vault} t={shownThreads.find((t) => t.id === sel.id)} byId={byId} onClose={() => setSel(null)} />}
        {sel?.kind === 'card' && byId.get(sel.id) && <CardPanel vault={vault} card={byId.get(sel.id)!} threads={shownThreads} byId={byId}
          onOpenMessage={onOpenMessage} onSelect={setSel} onLink={(a, b) => setLinking({ a, b })} onClose={() => setSel(null)} />}
      </>}
    </div>
  );
}

const center = (p: Pos): Pos => ({ x: p.x + NOTE_W / 2, y: p.y + NOTE_H / 2 });
const K_MIN = 0.35, K_MAX = 2;
const clampK = (k: number) => Math.min(K_MAX, Math.max(K_MIN, k));

type Drag =
  | { mode: 'pan'; sx: number; sy: number; tx: number; ty: number; moved: boolean }
  | { mode: 'move'; id: string; sx: number; sy: number; px: number; py: number; moved: boolean }
  | { mode: 'draw'; from: string };

function Canvas({ vault, cards, threads, filter, sel, onSelect, onLink }: {
  vault: Vault; cards: Card[]; threads: Thread[]; filter: Filter; sel: Sel; onSelect: (s: Sel) => void; onLink: (a: string, b: string) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [t, setT] = useState({ x: 0, y: 0, k: 1 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pointer, setPointer] = useState<Pos | null>(null);
  useEffect(() => { loadLayout(vault).then(setLayout); }, [vault]);
  const pos = useMemo(() => (layout ? placeCards(cards, layout) : {}), [cards, layout]);

  // Pinch (or ctrl + wheel) zooms around the pointer; a plain wheel or two-finger scroll pans.
  // A native listener, because React's wheel listener is passive and cannot stop the page from scrolling.
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      setT((o) => {
        if (!e.ctrlKey && !e.metaKey) return { ...o, x: o.x - e.deltaX, y: o.y - e.deltaY };
        const k = clampK(o.k * Math.exp(-e.deltaY * 0.01));
        return { k, x: mx - ((mx - o.x) * k) / o.k, y: my - ((my - o.y) * k) / o.k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [layout]);

  const toPlane = (cx: number, cy: number): Pos => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: (cx - r.left - t.x) / t.k, y: (cy - r.top - t.y) / t.k };
  };
  const zoomBy = (f: number) => {
    const r = wrap.current!.getBoundingClientRect(), mx = r.width / 2, my = r.height / 2;
    setT((o) => { const k = clampK(o.k * f); return { k, x: mx - ((mx - o.x) * k) / o.k, y: my - ((my - o.y) * k) / o.k }; });
  };
  const fit = () => {
    const ps = Object.values(pos); const r = wrap.current?.getBoundingClientRect();
    if (!ps.length || !r) return;
    const x0 = Math.min(...ps.map((p) => p.x)) - 30, y0 = Math.min(...ps.map((p) => p.y)) - 30;
    const x1 = Math.max(...ps.map((p) => p.x + NOTE_W)) + 30, y1 = Math.max(...ps.map((p) => p.y + NOTE_H)) + 30;
    const k = clampK(Math.min(1, r.width / (x1 - x0), r.height / (y1 - y0)));
    setT({ k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: (r.height - (y1 - y0) * k) / 2 - y0 * k });
  };

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.target as HTMLElement;
    const note = el.closest<HTMLElement>('[data-card]');
    if (el.closest('.pin') && note) setDrag({ mode: 'draw', from: note.dataset.card! });
    else if (el.closest('button, a, input, select, textarea')) return;
    else if (note) { const p = pos[note.dataset.card!]; setDrag({ mode: 'move', id: note.dataset.card!, sx: e.clientX, sy: e.clientY, px: p.x, py: p.y, moved: false }); }
    else setDrag({ mode: 'pan', sx: e.clientX, sy: e.clientY, tx: t.x, ty: t.y, moved: false });
    wrap.current!.setPointerCapture(e.pointerId);
    setPointer(toPlane(e.clientX, e.clientY));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    const far = (d: { sx: number; sy: number }) => Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 4;
    if (drag.mode === 'pan') { setT({ ...t, x: drag.tx + e.clientX - drag.sx, y: drag.ty + e.clientY - drag.sy }); if (!drag.moved && far(drag)) setDrag({ ...drag, moved: true }); }
    else if (drag.mode === 'move') {
      const p = { x: drag.px + (e.clientX - drag.sx) / t.k, y: drag.py + (e.clientY - drag.sy) / t.k };
      setLayout((l) => ({ positions: { ...(l?.positions ?? {}), [drag.id]: p } }));
      if (!drag.moved && far(drag)) setDrag({ ...drag, moved: true });
    } else setPointer(toPlane(e.clientX, e.clientY));
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    if (drag.mode === 'draw') {
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-card]')?.dataset.card;
      if (over && over !== drag.from) onLink(drag.from, over);
    } else if (drag.mode === 'move') {
      if (drag.moved && layout) void saveLayout(vault, { positions: { ...placeCards(cards, layout), ...layout.positions } });
      else onSelect({ kind: 'card', id: drag.id });
    } else if (!drag.moved) onSelect(null);
    setDrag(null); setPointer(null);
  };

  const size = Object.values(pos).reduce((s, p) => ({ w: Math.max(s.w, p.x + NOTE_W + 200), h: Math.max(s.h, p.y + NOTE_H + 200) }), { w: 800, h: 500 });
  const lit = (id: string) => matches(cards.find((c) => c.id === id)!, filter);
  // Several threads between the same two cards sit side by side instead of on top of each other.
  const nth = new Map<string, number>();
  const offset = (th: Thread) => { const k = [th.a, th.b].sort().join('|'); const n = nth.get(k) ?? 0; nth.set(k, n + 1); return n; };
  const from = drag?.mode === 'draw' ? pos[drag.from] : undefined;

  return (
    <div className="stack">
      <div className="row small">
        <button onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out">−</button>
        <button onClick={() => zoomBy(1.25)} aria-label="Zoom in">+</button>
        <button onClick={fit}>Fit</button>
        <span className="muted" aria-live="polite">{Math.round(t.k * 100)}%</span>
        <span className="muted">Drag a note to move it. Drag from its dot to another note to draw a thread.</span>
      </div>
      <div ref={wrap} className={`boardwrap${drag?.mode === 'pan' ? ' panning' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { setDrag(null); setPointer(null); }}>
        {layout && <div className="plane" data-zoom={t.k.toFixed(2)} style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`, width: size.w, height: size.h }}>
          <svg className="lines" width={size.w} height={size.h} aria-hidden="true">
            {threads.map((th) => {
              const a = pos[th.a], b = pos[th.b]; if (!a || !b) return null;
              const p = center(a), q = center(b);
              return <line key={th.id} x1={p.x} y1={p.y} x2={q.x} y2={q.y} className={`${th.by === 'user' ? 'own' : ''}${sel?.id === th.id ? ' on' : ''}${lit(th.a) || lit(th.b) ? '' : ' dim'}`} />;
            })}
            {from && pointer && <line className="drawing" x1={center(from).x} y1={center(from).y} x2={pointer.x} y2={pointer.y} />}
          </svg>
          {cards.map((c) => {
            const p = pos[c.id]; if (!p) return null;
            return <article key={c.id} data-card={c.id} aria-label={`Card: ${c.title}`} tabIndex={0}
              className={`note${sel?.id === c.id ? ' on' : ''}${matches(c, filter) ? '' : ' dim'}`} style={{ left: p.x, top: p.y, width: NOTE_W, height: NOTE_H }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect({ kind: 'card', id: c.id }); } }}>
              <span className="pin" title="Drag to another note to draw a thread" aria-hidden="true" />
              <h3>{c.title}</h3>
              <p className="small">{c.summary}</p>
            </article>;
          })}
          {threads.map((th) => {
            const a = pos[th.a], b = pos[th.b]; if (!a || !b) return null;
            const p = center(a), q = center(b), n = offset(th);
            return <button key={th.id} className={`tlabel small${sel?.id === th.id ? ' on' : ''}${lit(th.a) || lit(th.b) ? '' : ' dim'}`}
              style={{ left: (p.x + q.x) / 2, top: (p.y + q.y) / 2 + n * 34 }} title={th.reason || 'A thread you drew'}
              aria-label={`Thread: ${th.label}`} onClick={() => onSelect({ kind: 'thread', id: th.id })}>{th.label}</button>;
          })}
        </div>}
      </div>
    </div>
  );
}

function ListView({ cards, threads, filter, onSelect, onLink }: { cards: Card[]; threads: Thread[]; filter: Filter; onSelect: (s: Sel) => void; onLink: (a: string, b: string) => void }) {
  const shown = cards.filter((c) => matches(c, filter));
  const title = (id: string) => cards.find((c) => c.id === id)?.title ?? '';
  const [to, setTo] = useState<Record<string, string>>({});
  if (!shown.length) return <p className="muted">No cards match these filters.</p>;
  return <div className="stack listview">
    {shown.map((c) => {
      const mine = threads.filter((t) => t.a === c.id || t.b === c.id);
      return <article key={c.id} className="item stack" aria-label={`Card: ${c.title}`}>
        <h3>{c.title}</h3>
        <p>{c.summary}</p>
        {[...c.tags.people, ...c.tags.feelings, ...c.tags.places].length > 0 && <div className="small muted">{[...c.tags.people, ...c.tags.feelings, ...c.tags.places].join(' · ')}</div>}
        {mine.length > 0 && <ul className="small tlist">{mine.map((t) => <li key={t.id}>
          <button className="link" onClick={() => onSelect({ kind: 'thread', id: t.id })}>{t.label}</button> with "{title(t.a === c.id ? t.b : t.a)}"
          {t.reason && <div className="muted">{t.reason}</div>}
        </li>)}</ul>}
        <div className="row small">
          <button className="link" onClick={() => onSelect({ kind: 'card', id: c.id })}>Open</button>
          {cards.length > 1 && <>
            <select aria-label={`Link "${c.title}" to`} value={to[c.id] ?? ''} onChange={(e) => setTo({ ...to, [c.id]: e.target.value })} style={{ width: 'auto' }}>
              <option value="">Link to another card</option>
              {cards.filter((o) => o.id !== c.id).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </select>
            <button disabled={!to[c.id]} onClick={() => onLink(c.id, to[c.id])}>Link</button>
          </>}
        </div>
      </article>;
    })}
  </div>;
}

/** Naming the user's own thread. No AI: it is saved as they write it. */
function LinkForm({ vault, a, b, onDone }: { vault: Vault; a?: Card; b?: Card; onDone: () => void }) {
  const [label, setLabel] = useState('');
  const [err, setErr] = useState('');
  if (!a || !b) return null;
  const save = async () => {
    try { await drawThread(vault, a.id, b.id, label); onDone(); } catch { setErr("Void couldn't save this thread. Try again."); }
  };
  return <form className="item stack panel" aria-label="New thread" onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <div className="small muted">A thread between "{a.title}" and "{b.title}"</div>
    <label className="stack small"><span>What do they share?</span>
      <input type="text" aria-label="Thread label" autoFocus placeholder="For example: same person, or sleep" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
    {err && <div className="err small" role="alert">{err}</div>}
    <div className="row"><button className="primary" type="submit">Save thread</button><button type="button" onClick={onDone}>Cancel</button></div>
  </form>;
}

function ThreadPanel({ vault, t, byId, onClose }: { vault: Vault; t?: Thread; byId: Map<string, Card>; onClose: () => void }) {
  const [label, setLabel] = useState<string | null>(null);
  if (!t) return null;
  const a = byId.get(t.a)!, b = byId.get(t.b)!;
  return <section className="item stack panel" aria-label="Selected thread">
    <div className="row spread"><h3>{t.label}</h3><button className="link small" onClick={onClose}>Close</button></div>
    <div className="small muted">Between "{a.title}" and "{b.title}". {t.by === 'void' ? 'Void suggested this and you kept it.' : 'You drew this.'}</div>
    {t.reason && <p className="reason">{t.reason}</p>}
    {t.by === 'void' && <ul className="quotes small muted"><li>"{t.quotes[0]}" ({a.title})</li><li>"{t.quotes[1]}" ({b.title})</li></ul>}
    {label !== null
      ? <form className="row" onSubmit={(e) => { e.preventDefault(); void renameThread(vault, t.id, label).then(() => setLabel(null)); }}>
        <input type="text" aria-label="Thread label" value={label} onChange={(e) => setLabel(e.target.value)} style={{ flex: 1, width: 'auto' }} />
        <button className="primary" type="submit" disabled={!label.trim()}>Save</button><button type="button" onClick={() => setLabel(null)}>Cancel</button></form>
      : <div className="row"><button onClick={() => setLabel(t.label)}>Rename</button><button onClick={() => { void removeThread(vault, t.id); onClose(); }}>Unlink</button></div>}
  </section>;
}

function CardPanel({ vault, card: c, threads, byId, onOpenMessage, onSelect, onLink, onClose }: {
  vault: Vault; card: Card; threads: Thread[]; byId: Map<string, Card>; onOpenMessage: (id: string) => void; onSelect: (s: Sel) => void; onLink: (a: string, b: string) => void; onClose: () => void;
}) {
  const [msgs, setMsgs] = useState<Map<string, Message>>(new Map());
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState('');
  useEffect(() => { vault.list<Message>('messages').then((all) => setMsgs(new Map(all.map((m) => [m.id, m])))); }, [vault, c]);
  const [edit, setEdit] = useState<{ title: string; summary: string; points: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const mine = threads.filter((t) => t.a === c.id || t.b === c.id);
  const tags = [...c.tags.people, ...c.tags.feelings, ...c.tags.places];
  return <section className="item stack panel" aria-label="Selected card">
    <div className="row spread"><h3>{c.title}</h3><button className="link small" onClick={onClose}>Close</button></div>
    {edit
      ? <form className="stack" onSubmit={(e) => { e.preventDefault(); void updateCard(vault, c.id, { title: edit.title, summary: edit.summary, points: edit.points.split('\n') }).then(() => setEdit(null)); }}>
        <input type="text" aria-label="Card title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
        <textarea aria-label="Card summary" rows={2} value={edit.summary} onChange={(e) => setEdit({ ...edit, summary: e.target.value })} />
        <textarea aria-label="Card main points, one per line" rows={3} value={edit.points} onChange={(e) => setEdit({ ...edit, points: e.target.value })} />
        <div className="row"><button className="primary" type="submit" disabled={!edit.title.trim()}>Save</button><button type="button" onClick={() => setEdit(null)}>Cancel</button></div></form>
      : <><p>{c.summary}</p>
        {c.points.length > 0 && <ul className="small">{c.points.map((x) => <li key={x}>{x}</li>)}</ul>}
        <div className="row small"><button onClick={() => setEdit({ title: c.title, summary: c.summary, points: c.points.join('\n') })}>Edit card</button>
          {confirmDel
            ? <><button className="danger" onClick={() => { void deleteCard(vault, c.id); onClose(); }}>Yes, delete this card</button><button onClick={() => setConfirmDel(false)}>Keep it</button></>
            : <button onClick={() => setConfirmDel(true)}>Delete card</button>}</div></>}
    {tags.length > 0 && <div className="small muted">{tags.join(' · ')}</div>}
    {mine.length > 0 && <ul className="small tlist">{mine.map((t) => <li key={t.id}>
      <button className="link" onClick={() => onSelect({ kind: 'thread', id: t.id })}>{t.label}</button> with "{byId.get(t.a === c.id ? t.b : t.a)?.title}"</li>)}</ul>}
    {byId.size > 1 && <div className="row small">
      <select aria-label={`Link "${c.title}" to`} value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 'auto' }}>
        <option value="">Link to another card</option>
        {[...byId.values()].filter((o) => o.id !== c.id).map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
      </select>
      <button disabled={!to} onClick={() => onLink(c.id, to)}>Link</button></div>}
    <button className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the whole story' : 'The whole story'}</button>
    {open && <ol className="story stack">
      {[...new Set(c.sources.map((s) => s.messageId))].map((id) => {
        const m = msgs.get(id);
        return <li key={id}>
          {m ? <><div className="small muted">{m.day}{m.source !== 'typed' ? ' · voice note' : ''}</div><p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>
            <button className="link small" onClick={() => onOpenMessage(id)}>Go to this message</button></>
            : <p className="small muted">This message is no longer here.</p>}
        </li>;
      })}
    </ol>}
  </section>;
}
