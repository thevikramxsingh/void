// Moments inside an episode (F14): what happened, how it felt, what I wish had happened, who I blame, a feeling image,
// and every other place it came up. Written by hand here, or drafted from Talk.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Message } from '../lib/types';
import type { Card } from '../lib/cards';
import { addMention, createMoment, deleteMoment, listMoments, momentEvents, PALETTE, removeMention, updateMoment, type Moment, type MomentFields } from '../lib/moments';

const MAX_PHOTO = 2 * 1024 * 1024;
const EMPTY: MomentFields = { title: '', what: '', felt: '', wish: '', blame: '', emoji: '🙂', color: PALETTE[0] };

export function useMoments(vault: Vault) {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listMoments(vault), vault.list<Message>('messages')]).then(([m, x]) => { if (live) { setMoments(m); setMessages(x); } });
    load();
    momentEvents.addEventListener('change', load);
    return () => { live = false; momentEvents.removeEventListener('change', load); };
  }, [vault]);
  return { moments, messages };
}

export function MomentList({ vault, episodeId, moments, cards, messages, onOpenMessage }: { vault: Vault; episodeId: string; moments: Moment[]; cards: Card[]; messages: Message[]; onOpenMessage: (id: string) => void }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="stack">
      {moments.map((m) => <MomentBox key={m.id} vault={vault} m={m} all={moments} cards={cards} messages={messages} onOpenMessage={onOpenMessage} />)}
      {adding
        ? <MomentForm initial={EMPTY} label="Save moment" onCancel={() => setAdding(false)} onSave={async (f) => { await createMoment(vault, episodeId, f); setAdding(false); }} />
        : <button className="link small" onClick={() => setAdding(true)}>Add a moment</button>}
    </div>
  );
}

function MomentBox({ vault, m, all, cards, messages, onOpenMessage }: { vault: Vault; m: Moment; all: Moment[]; cards: Card[]; messages: Message[]; onOpenMessage: (id: string) => void }) {
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState(false);
  if (edit) return <MomentForm initial={m} label="Save changes" onCancel={() => setEdit(false)} onSave={async (f) => { await updateMoment(vault, m.id, f); setEdit(false); }} />;
  const label = (x: Moment['mentions'][number]) =>
    x.kind === 'card' ? cards.find((c) => c.id === x.id)?.title : x.kind === 'moment' ? all.find((o) => o.id === x.id)?.title : messages.find((o) => o.id === x.id)?.text.slice(0, 90);
  const shown = m.mentions.filter((x) => label(x));
  const candidates = cards.filter((c) => !m.mentions.some((x) => x.kind === 'card' && x.id === c.id));
  return (
    <article className="item stack moment" aria-label={`Moment: ${m.title}`}>
      <div className="row">
        <span className="feeling" aria-hidden="true" style={{ background: m.color }}>{m.photo ? <img src={m.photo} alt="" /> : m.emoji}</span>
        <h4>{m.title}</h4>
      </div>
      <dl className="small">
        <dt>What happened</dt><dd>{m.what}</dd>
        {m.felt && <><dt>How it felt</dt><dd>{m.felt}</dd></>}
        {m.wish && <><dt>What I wish had happened</dt><dd>{m.wish}</dd></>}
        {m.blame && <><dt>Who I blame</dt><dd>{m.blame}</dd></>}
      </dl>
      {m.sources.length > 0 && <ul className="quotes small muted">{m.sources.map((s) => <li key={s.messageId + s.quote}>"{s.quote}"</li>)}</ul>}
      <div className="row small">
        <button className="link small" aria-expanded={open} onClick={() => setOpen(!open)}>{shown.length === 1 ? 'Came up 1 other time' : `Came up in ${shown.length} places`}</button>
        <button className="link small" onClick={() => setEdit(true)}>Edit</button>
        <button className="link small" onClick={() => void deleteMoment(vault, m.id)}>Delete</button>
      </div>
      {open && <ul className="small" aria-label="Everywhere this came up">
        {shown.map((x) => <li key={x.kind + x.id}>
          <span className="muted">{x.kind === 'card' ? 'Card' : x.kind === 'moment' ? 'Moment' : 'You said'}: </span>{label(x)}{' '}
          {x.kind === 'message' && <button className="link small" onClick={() => onOpenMessage(x.id)}>Go to this message</button>}
          <button className="link small" onClick={() => void removeMention(vault, m.id, x.kind, x.id)}>Remove link</button></li>)}
        {candidates.length > 0 && <li><select aria-label="Link a card" value="" onChange={(e) => e.target.value && void addMention(vault, m.id, 'card', e.target.value)}>
          <option value="">Link a card…</option>{candidates.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></li>}
      </ul>}
    </article>
  );
}

function MomentForm({ initial, label, onSave, onCancel }: { initial: MomentFields; label: string; onSave: (f: MomentFields) => Promise<void>; onCancel: () => void }) {
  const [f, setF] = useState<MomentFields>({ title: initial.title, what: initial.what, felt: initial.felt, wish: initial.wish, blame: initial.blame, emoji: initial.emoji, color: initial.color, photo: initial.photo });
  const [err, setErr] = useState('');
  const set = (k: keyof MomentFields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const photo = (file?: File) => {
    if (!file) return;
    if (file.size > MAX_PHOTO) { setErr('That photo is over 2 MB. Pick a smaller one.'); return; }
    const r = new FileReader(); r.onload = () => { setErr(''); setF((x) => ({ ...x, photo: String(r.result) })); }; r.readAsDataURL(file);
  };
  return (
    <form className="item stack" aria-label="Moment" onSubmit={(e) => { e.preventDefault(); if (f.title.trim() && f.what.trim()) void onSave({ ...f, title: f.title.trim(), what: f.what.trim(), felt: f.felt.trim(), wish: f.wish.trim(), blame: f.blame.trim() }); }}>
      <input type="text" aria-label="Moment title" placeholder="A few words for it" value={f.title} onChange={set('title')} />
      <textarea aria-label="What happened" rows={2} value={f.what} onChange={set('what')} placeholder="What happened" />
      <textarea aria-label="How it felt" rows={2} value={f.felt} onChange={set('felt')} placeholder="How it felt" />
      <textarea aria-label="What I wish had happened" rows={2} value={f.wish} onChange={set('wish')} placeholder="What I wish had happened differently" />
      <input type="text" aria-label="Who I blame, if anyone" value={f.blame} onChange={set('blame')} placeholder="Who I blame, if anyone (leave empty if nobody)" />
      <div className="row">
        <input type="text" aria-label="Feeling emoji" className="emoji-input" value={f.emoji} maxLength={8} onChange={set('emoji')} />
        {PALETTE.map((c) => <button type="button" key={c} className="swatch" aria-label={`Colour ${c}`} aria-pressed={f.color === c} style={{ background: c }} onClick={() => setF({ ...f, color: c })} />)}
        <label className="small">Photo (optional) <input type="file" accept="image/*" aria-label="Add a photo" onChange={(e) => photo(e.target.files?.[0])} /></label>
        {f.photo && <button type="button" className="link small" onClick={() => setF({ ...f, photo: undefined })}>Remove photo</button>}
      </div>
      {err && <div className="err small" role="alert">{err}</div>}
      <div className="row"><button className="primary" type="submit" disabled={!f.title.trim() || !f.what.trim()}>{label}</button><button type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}
