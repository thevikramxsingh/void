// Chapters (F13): the main topics of the user's story, with episodes. Void proposes them (always with the user's own words);
// the user keeps, renames, merges, reorders, deletes or creates. Opening this screen runs the proposal when it is due.
import { useEffect, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Creds } from '../lib/jobs';
import { listCards, cardEvents, type Card } from '../lib/cards';
import {
  chapterEvents, chaptersDue, createChapter, createEpisode, deleteChapter, deleteEpisode, dismissChapterProposal, keepChapterProposal, listChapterProposals,
  listChapters, listEpisodes, mergeChapters, moveChapter, moveEpisode, proposeChapters, renameChapter, renameEpisode, setEpisodeCards,
  type Chapter, type ChapterProposal, type Episode,
} from '../lib/chapters';
import type { Message } from '../lib/types';
import type { Moment } from '../lib/moments';
import { Tray } from './Tray';
import { MomentList, useMoments } from './Moments';
import { Flowchart, ReadEpisode } from './StoryViews';

export function ChaptersView({ vault, creds, onOpenMessage }: { vault: Vault; creds: Creds | null; onOpenMessage: (id: string) => void }) {
  const { moments, messages } = useMoments(vault);
  const [mode, setMode] = useState<'manage' | 'flow' | 'read'>('manage');
  const [reading, setReading] = useState<string | undefined>();
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [proposals, setProposals] = useState<ChapterProposal[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState('');

  useEffect(() => {
    let live = true;
    const load = () => void Promise.all([listChapters(vault), listEpisodes(vault), listChapterProposals(vault), listCards(vault)])
      .then(([c, e, p, k]) => { if (live) { setChapters(c); setEpisodes(e); setProposals(p); setCards(k); } });
    load();
    chapterEvents.addEventListener('change', load); cardEvents.addEventListener('change', load);
    return () => { live = false; chapterEvents.removeEventListener('change', load); cardEvents.removeEventListener('change', load); };
  }, [vault]);

  const run = async () => {
    if (!creds) { setNote('Add your AI key in Settings first.'); return; }
    setBusy(true); setNote('');
    try { const got = await proposeChapters(vault, creds); if (!got.length) setNote('Nothing new to suggest yet.'); }
    catch (e) { setNote(e instanceof Error ? e.message : "Void couldn't look for chapters right now. Try again."); }
    setBusy(false);
  };
  // Opening Chapters runs the proposal when about 5 cards exist and some are new since the last run. No tap needed.
  useEffect(() => {
    if (!creds) return;
    let live = true;
    void chaptersDue(vault).then((due) => { if (due && live) void run(); });
    return () => { live = false; };
  }, [vault]); // eslint-disable-line react-hooks/exhaustive-deps

  const cardTitle = (id: string) => cards.find((c) => c.id === id)?.title ?? 'a card';
  const unplaced = cards.filter((c) => !episodes.some((e) => e.cardIds.includes(c.id)));

  return (
    <section className="stack" aria-label="Chapters">
      <div className="row spread">
        <h1>Chapters</h1>
        <button disabled={busy || !cards.length} onClick={() => void run()}>{busy ? 'Looking…' : 'Look for chapters'}</button>
      </div>
      <div className="row small" role="tablist" aria-label="Views">
        {([['manage', 'Chapters'], ['flow', 'Flowchart'], ['read', 'Read an episode']] as const).map(([m, l]) =>
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}>{l}</button>)}
      </div>
      {mode === 'flow' && <Flowchart data={{ chapters, episodes, moments }} onRead={(id) => { setReading(id); setMode('read'); }} />}
      {mode === 'read' && <ReadEpisode data={{ chapters, episodes, moments }} start={reading} />}
      {mode === 'manage' && <>
      {!chapters.length && !proposals.length && <p className="muted">The main topics of your story, each with its episodes. Void suggests them once you have about five cards. Nothing appears here until you keep it.</p>}
      <Tray count={proposals.length} note={note || undefined}>
        {proposals.map((p) => <Proposal key={p.id} vault={vault} p={p} cardTitle={cardTitle} />)}
      </Tray>
      {chapters.map((c, i) => <ChapterBox key={c.id} vault={vault} c={c} first={i === 0} last={i === chapters.length - 1} others={chapters.filter((x) => x.id !== c.id)}
        episodes={episodes.filter((e) => e.chapterId === c.id)} cards={cards} moments={moments} messages={messages} onOpenMessage={onOpenMessage} />)}
      {chapters.length > 0 && unplaced.length > 0 && <p className="small muted">Not in any episode yet: {unplaced.map((c) => c.title).join(', ')}.</p>}
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (adding.trim()) { void createChapter(vault, adding); setAdding(''); } }}>
        <input type="text" aria-label="New chapter name" placeholder="Add a chapter of your own" value={adding} onChange={(e) => setAdding(e.target.value)} />
        <button type="submit" disabled={!adding.trim()}>Add chapter</button>
      </form></>}
    </section>
  );
}

function Proposal({ vault, p, cardTitle }: { vault: Vault; p: ChapterProposal; cardTitle: (id: string) => string }) {
  const [name, setName] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const act = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); } catch { setErr("Void couldn't save this. Try again."); } };
  return (
    <article className="item proposal stack" aria-label={`Proposed chapter: ${p.name}`}>
      <div className="small muted">{p.selfClaimed ? 'A label you used for yourself' : 'A chapter'}</div>
      {name === null ? <h3>{p.name}</h3> : <input type="text" aria-label="Chapter name" value={name} onChange={(e) => setName(e.target.value)} />}
      <p className="small">{p.selfClaimed ? 'You said' : 'It comes from what you said'}: "{p.quote}"</p>
      <ul className="small muted">{p.episodes.map((e) => <li key={e.name}><b>{e.name}</b>: {e.cardIds.map(cardTitle).join(', ')}</li>)}</ul>
      {err && <div className="err small" role="alert">{err}</div>}
      <div className="row">
        <button className="primary" disabled={name !== null && !name.trim()} onClick={() => void act(() => keepChapterProposal(vault, p, name ? { name } : undefined))}>Keep</button>
        {name === null && <button onClick={() => setName(p.name)}>Rename</button>}
        <button onClick={() => void act(() => dismissChapterProposal(vault, p.id))}>Dismiss</button>
      </div>
    </article>
  );
}

function ChapterBox({ vault, c, first, last, others, episodes, cards, moments, messages, onOpenMessage }: { vault: Vault; c: Chapter; first: boolean; last: boolean; others: Chapter[]; episodes: Episode[]; cards: Card[]; moments: Moment[]; messages: Message[]; onOpenMessage: (id: string) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [newEp, setNewEp] = useState('');
  return (
    <article className="item stack" aria-label={`Chapter: ${c.name}`}>
      <div className="row spread">
        {name === null ? <h2>{c.name}</h2>
          : <form className="row" onSubmit={(e) => { e.preventDefault(); void renameChapter(vault, c.id, { name }); setName(null); }}>
            <input type="text" aria-label="Chapter name" value={name} onChange={(e) => setName(e.target.value)} /><button type="submit" disabled={!name.trim()}>Save</button></form>}
        <span className="row small">
          <button aria-label={`Move ${c.name} up`} disabled={first} onClick={() => void moveChapter(vault, c.id, -1)}>↑</button>
          <button aria-label={`Move ${c.name} down`} disabled={last} onClick={() => void moveChapter(vault, c.id, 1)}>↓</button>
          {name === null && <button onClick={() => setName(c.name)}>Rename</button>}
          {others.length > 0 && <button onClick={() => setMerging(!merging)}>Merge into…</button>}
          <button onClick={() => void deleteChapter(vault, c.id)}>Delete</button>
        </span>
      </div>
      {c.quote && <p className="small muted">{c.selfClaimed ? 'You said' : 'From what you said'}: "{c.quote}"</p>}
      {merging && <select aria-label="Chapter to merge into" defaultValue="" onChange={(e) => e.target.value && void mergeChapters(vault, c.id, e.target.value)}>
        <option value="">Choose a chapter</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
      {episodes.map((e, i) => <EpisodeBox key={e.id} vault={vault} e={e} first={i === 0} last={i === episodes.length - 1} cards={cards} moments={moments.filter((m) => m.episodeId === e.id)} messages={messages} onOpenMessage={onOpenMessage} />)}
      <form className="row" onSubmit={(ev) => { ev.preventDefault(); if (newEp.trim()) { void createEpisode(vault, c.id, newEp); setNewEp(''); } }}>
        <input type="text" aria-label={`New episode in ${c.name}`} placeholder="Add an episode" value={newEp} onChange={(ev) => setNewEp(ev.target.value)} />
        <button type="submit" disabled={!newEp.trim()}>Add episode</button>
      </form>
    </article>
  );
}

function EpisodeBox({ vault, e, first, last, cards, moments, messages, onOpenMessage }: { vault: Vault; e: Episode; first: boolean; last: boolean; cards: Card[]; moments: Moment[]; messages: Message[]; onOpenMessage: (id: string) => void }) {
  const [name, setName] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const mine = e.cardIds.map((id) => cards.find((c) => c.id === id)).filter((c): c is Card => !!c);
  return (
    <div className="stack episode" role="group" aria-label={`Episode: ${e.name}`}>
      <div className="row spread">
        {name === null ? <h3>{e.name}</h3>
          : <form className="row" onSubmit={(ev) => { ev.preventDefault(); void renameEpisode(vault, e.id, name); setName(null); }}>
            <input type="text" aria-label="Episode name" value={name} onChange={(ev) => setName(ev.target.value)} /><button type="submit" disabled={!name.trim()}>Save</button></form>}
        <span className="row small">
          <button aria-label={`Move ${e.name} up`} disabled={first} onClick={() => void moveEpisode(vault, e.id, -1)}>↑</button>
          <button aria-label={`Move ${e.name} down`} disabled={last} onClick={() => void moveEpisode(vault, e.id, 1)}>↓</button>
          {name === null && <button onClick={() => setName(e.name)}>Rename</button>}
          {sure ? <><span>Delete its {moments.length} moments too?</span><button onClick={() => void deleteEpisode(vault, e.id)}>Yes, delete</button><button onClick={() => setSure(false)}>No</button></>
            : <button onClick={() => (moments.length ? setSure(true) : void deleteEpisode(vault, e.id))}>Delete</button>}
        </span>
      </div>
      <ul className="small">{mine.map((c) => <li key={c.id}>{c.title} <button className="link small" onClick={() => void setEpisodeCards(vault, e.id, e.cardIds.filter((x) => x !== c.id))}>Take out</button></li>)}</ul>
      {cards.some((c) => !e.cardIds.includes(c.id)) && <select aria-label={`Add a card to ${e.name}`} value="" onChange={(ev) => ev.target.value && void setEpisodeCards(vault, e.id, [...e.cardIds, ev.target.value])}>
        <option value="">Add a card…</option>{cards.filter((c) => !e.cardIds.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select>}
      <MomentList vault={vault} episodeId={e.id} moments={moments} cards={cards} messages={messages} onOpenMessage={onOpenMessage} />
    </div>
  );
}
