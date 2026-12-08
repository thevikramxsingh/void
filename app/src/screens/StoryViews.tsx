// The two story views (F15): the flowchart of every chapter, episode and moment on one zoomable canvas, and a calm
// reading view of one episode. Code only, no AI.
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { Chapter, Episode } from '../lib/chapters';
import type { Moment } from '../lib/moments';
import { layoutStory, readingOrder, type StoryGraph, type StoryNode } from '../lib/story';

interface Data { chapters: Chapter[]; episodes: Episode[]; moments: Moment[] }
type T = { x: number; y: number; k: number };
const MIN_K = 0.1, MAX_K = 3;

/** The drawing is its own memoised piece, so panning (which changes only the transform) never redraws the boxes. */
const Drawing = memo(function Drawing({ g, sel, onPick }: { g: StoryGraph; sel: string | null; onPick: (n: StoryNode) => void }) {
  const at = useMemo(() => new Map(g.nodes.map((n) => [n.id, n])), [g]);
  return <>
    {g.edges.map((e, i) => {
      const a = at.get(e.from), b = at.get(e.to);
      if (!a || !b) return null;
      return e.kind === 'contains'
        ? <line key={i} className="edge" x1={a.x + a.w} y1={a.y + a.h / 2} x2={b.x} y2={b.y + b.h / 2} />
        : <path key={i} className="edge link" d={`M${a.x + a.w / 2},${a.y + a.h} Q${(a.x + b.x) / 2 + a.w / 2},${Math.max(a.y, b.y) + 60} ${b.x + b.w / 2},${b.y + b.h}`} fill="none" />;
    })}
    {g.nodes.map((n) => (
      <g key={n.id} className={`snode ${n.kind}${sel === n.id ? ' sel' : ''}`} role="button" tabIndex={0} aria-label={`${n.kind === 'moment' ? 'Moment' : n.kind === 'episode' ? 'Episode' : 'Chapter'}: ${n.label}`}
        onClick={(e) => { e.stopPropagation(); onPick(n); }} onKeyDown={(e) => { if (e.key === 'Enter') onPick(n); }}>
        <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={6} style={n.color ? { fill: n.color } : undefined} />
        <text x={n.x + 8} y={n.y + n.h / 2 + 4}>{n.emoji ? `${n.emoji} ` : ''}{n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label}</text>
      </g>
    ))}
  </>;
});

export function Flowchart({ data, onRead }: { data: Data; onRead: (episodeId: string) => void }) {
  const g = useMemo(() => layoutStory(data.chapters, data.episodes, data.moments), [data.chapters, data.episodes, data.moments]);
  const wrap = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<T>({ x: 0, y: 0, k: 1 });
  const [sel, setSel] = useState<StoryNode | null>(null);
  const drag = useRef<{ sx: number; sy: number; tx: number; ty: number; moved: boolean } | null>(null);

  const fit = () => {
    const el = wrap.current; if (!el) return;
    const k = Math.min(1, Math.max(MIN_K, Math.min(el.clientWidth / g.width, el.clientHeight / g.height)));
    setT({ k, x: Math.max(0, (el.clientWidth - g.width * k) / 2), y: 0 });
  };
  useEffect(fit, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = (f: number, cx?: number, cy?: number) => setT((o) => {
    const k = Math.min(MAX_K, Math.max(MIN_K, o.k * f)), el = wrap.current;
    const px = cx ?? (el?.clientWidth ?? 0) / 2, py = cy ?? (el?.clientHeight ?? 0) / 2;
    return { k, x: px - (px - o.x) * (k / o.k), y: py - (py - o.y) * (k / o.k) };
  });
  // A native wheel listener: React's is passive and cannot stop the page scrolling. Wheel zooms, drag pans.
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const on = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, []);

  const down = (e: RPointerEvent) => { drag.current = { sx: e.clientX, sy: e.clientY, tx: t.x, ty: t.y, moved: false }; };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 4) d.moved = true;
    if (d.moved) setT((o) => ({ ...o, x: d.tx + e.clientX - d.sx, y: d.ty + e.clientY - d.sy }));
  };
  const moment = sel?.kind === 'moment' ? data.moments.find((m) => m.id === sel.id) : undefined;
  const episode = sel ? (sel.kind === 'episode' ? sel.id : moment?.episodeId) : undefined;

  if (!g.nodes.length) return <p className="muted">Nothing to draw yet. Keep a chapter, then add moments to its episodes.</p>;
  return (
    <section className="stack" aria-label="Flowchart">
      <div className="row small">
        <button onClick={() => zoom(1 / 1.25)} aria-label="Zoom out">−</button>
        <button onClick={() => zoom(1.25)} aria-label="Zoom in">+</button>
        <button onClick={fit}>Fit</button>
        <span className="muted" aria-live="polite">{Math.round(t.k * 100)}%</span>
        <span className="muted">Drag to move around. Click a box to open it.</span>
      </div>
      <div ref={wrap} className="flowwrap" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerLeave={() => { drag.current = null; }}>
        <svg width="100%" height="100%" role="img" aria-label="Chapters, episodes and moments" data-zoom={t.k.toFixed(2)}>
          <g transform={`translate(${t.x} ${t.y}) scale(${t.k})`}><Drawing g={g} sel={sel?.id ?? null} onPick={setSel} /></g>
        </svg>
      </div>
      {sel && <article className="item stack" aria-label="Opened">
        <div className="row spread"><b>{moment ? moment.title : sel.label}</b><button className="link small" onClick={() => setSel(null)}>Close</button></div>
        {moment && <dl className="small"><dt>What happened</dt><dd>{moment.what}</dd>{moment.felt && <><dt>How it felt</dt><dd>{moment.felt}</dd></>}
          {moment.wish && <><dt>What I wish had happened</dt><dd>{moment.wish}</dd></>}{moment.blame && <><dt>Who I blame</dt><dd>{moment.blame}</dd></>}</dl>}
        {sel.kind === 'chapter' && <p className="small muted">{data.episodes.filter((e) => e.chapterId === sel.id).length} episodes</p>}
        {episode && <button className="link small" onClick={() => onRead(episode)}>Read this episode</button>}
      </article>}
    </section>
  );
}

export function ReadEpisode({ data, start }: { data: Data; start?: string }) {
  const list = useMemo(() => readingOrder(data.chapters, data.episodes, data.moments), [data]);
  const [id, setId] = useState(start ?? '');
  useEffect(() => { if (start) setId(start); }, [start]);
  const i = Math.max(0, list.findIndex((x) => x.episode.id === id));
  const cur = list[i];
  if (!cur) return <p className="muted">Nothing to read yet. Keep a chapter, then add moments to its episodes.</p>;
  return (
    <section className="stack reading" aria-label="Read an episode">
      <div className="row spread">
        <button disabled={i === 0} onClick={() => setId(list[i - 1].episode.id)}>← Earlier</button>
        <select aria-label="Episode to read" value={cur.episode.id} onChange={(e) => setId(e.target.value)}>
          {list.map((x) => <option key={x.episode.id} value={x.episode.id}>{x.chapter.name}: {x.episode.name}</option>)}</select>
        <button disabled={i === list.length - 1} onClick={() => setId(list[i + 1].episode.id)}>Later →</button>
      </div>
      <header><div className="small muted">{cur.chapter.name}</div><h2>{cur.episode.name}</h2></header>
      {!cur.moments.length && <p className="muted">No moments in this episode yet.</p>}
      {cur.moments.map((m) => <article key={m.id} className="stack" aria-label={`Page: ${m.title}`}>
        <h3><span aria-hidden="true">{m.emoji} </span>{m.title}</h3>
        <p>{m.what}</p>
        {m.felt && <p>It felt like this: {m.felt}</p>}
        {m.wish && <p>I wish: {m.wish}</p>}
        {m.blame && <p className="muted">I blame: {m.blame}</p>}
      </article>)}
    </section>
  );
}
