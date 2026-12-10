import { useCallback, useEffect, useRef, useState } from 'react';
import type { Vault } from '../lib/store';
import type { Message, People, Person, Profile, Settings } from '../lib/types';
import { NO_FLAGS } from '../lib/types';
import { respond } from '../lib/chat';
import { dayOf, indexMessage, searchMemory } from '../lib/memory';
import { ProviderError, isReady } from '../lib/providers';
import { JobFailed } from '../lib/jobs';
import { whatsappUrl } from '../lib/people';
import { bumpUsage } from '../lib/usage';
import { canTranscribe, checkAudio, confirmVoice, transcribe, type Draft } from '../lib/voice';
import { VoiceBar, VoiceDraft, audioSeconds } from './Voice';
import { cardRunDue, extractCards, pendingMessages } from '../lib/cards';
import { CardTray, StorySoFar } from './Cards';
import { MomentNudge } from './MomentNudge';
import { FollowUps, HelpCard } from './Coping';
import { WinFlash } from './Wins';
import { BoosterBar } from './BoosterBar';
import { activeBooster, boosterContext, boosterDue, DEFAULT_AWAY_DAYS, startBooster, type Booster } from '../lib/boosters';
import { ReachOut } from './ReachOut';
import { spiralNoticed } from '../lib/coping';
import { lowMoodNoticed } from '../lib/nudge';

interface Props { vault: Vault; settings: Settings; profile: Profile; people: People; goSettings: () => void; onSettings: (s: Settings) => void; focus?: string | null }

const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const newTopic = () => `t-${rid()}`;
/** A session ends when the user leaves Talk, starts a new topic, or is idle this long (agent plan 3.1). */
const IDLE_MS = 10 * 60 * 1000;

export function Talk({ vault, settings, profile, people, goSettings, onSettings, focus }: Props) {
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [topic, setTopic] = useState(newTopic);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const [group, setGroup] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [voiceBusy, setVoiceBusy] = useState<'' | 'transcribing' | 'saving'>('');
  const [dragging, setDragging] = useState(false);

  // The newest message that sounds like a formative moment (never a heavy one) gets the offer to save it.
  const lastMoment = [...(msgs ?? [])].reverse().find((m) => m.role === 'user' && m.flags?.moment && !m.flags?.heavy)?.id;
  // F17: a calm card with one thing that helped, when overthinking is noticed in the newest message or the user asks for it.
  const [badMoment, setBadMoment] = useState(false);
  const [hushed, setHushed] = useState<string | null>(null);
  const lastUser = [...(msgs ?? [])].reverse().find((m) => m.role === 'user');
  const [calmFor, setCalmFor] = useState<{ topic: string; id: string } | null>(null);
  const spiral = spiralNoticed(msgs ?? [], settings.detection, hushed, calmFor && calmFor.topic === topic ? calmFor.id : null);
  // The first time it comes up in this topic, remember which message brought it, so later messages don't repeat it.
  useEffect(() => { if (spiral && lastUser && (!calmFor || calmFor.topic !== topic)) setCalmFor({ topic, id: lastUser.id }); }, [spiral, lastUser?.id, topic]); // eslint-disable-line react-hooks/exhaustive-deps
  // F20: the 8-minute nudge, when low mood is noticed in the newest message or the user taps I'm low.
  const [lowTap, setLowTap] = useState<string | null>(null);
  const [lowHushed, setLowHushed] = useState<string | null>(null);
  const lowNoticed = lowMoodNoticed(msgs ?? [], settings.detection, lowHushed);
  const justListen = !!settings.justListen;
  const creds = { provider: settings.provider, apiKey: settings.apiKey };
  const hasKey = isReady(settings.provider, settings.apiKey);
  // F21: a check-in after time away, once per return.
  const [booster, setBooster] = useState<Booster | undefined>();
  const askedBooster = useRef(false);
  useEffect(() => { let live = true; void activeBooster(vault, topic).then((b) => { if (live) setBooster(b); }); return () => { live = false; }; }, [vault, topic]);
  useEffect(() => {
    if (!msgs || !hasKey || askedBooster.current) return;
    askedBooster.current = true;
    void boosterDue(vault, new Date(), settings.boosterDays ?? DEFAULT_AWAY_DAYS).then(async (due) => {
      if (!due) return;
      try { const b = await startBooster(vault, creds, new Date(), settings.boosterDays ?? DEFAULT_AWAY_DAYS); setTopic(b.topic); setBooster(b.booster); setMsgs((cur) => [...(cur ?? []), b.message]); }
      catch { /* nothing to remember yet, or the provider is down: Talk opens as usual */ }
    });
  }, [msgs, hasKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cards (F9): one card run when a session ends. Failures are shown by the tray and the messages stay pending for the next run.
  const ending = useRef({ topic, creds, hasKey });
  ending.current = { topic, creds, hasKey };
  const endSession = useCallback((t: string) => {
    const { creds: c, hasKey: k } = ending.current;
    if (k) extractCards(vault, c, t, { auto: true }).catch(() => { /* reported through cardEvents 'failed' */ });
  }, [vault]);

  useEffect(() => {
    vault.list<Message>('messages').then((all) => {
      all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      setMsgs(all);
      const last = all[all.length - 1];
      const current = last && last.day === dayOf(new Date()) ? last.topic : null;
      if (current) setTopic(current); // same day: carry on
      // Sessions that ended while Void was closed (tab shut, earlier days) still get their card run.
      for (const t of new Set(all.map((m) => m.topic))) if (t !== current) endSession(t);
    });
    return () => endSession(ending.current.topic); // leaving Talk ends the session
  }, [vault, endSession]);
  useEffect(() => {
    if (!msgs?.length) return;
    const id = setTimeout(() => endSession(ending.current.topic), IDLE_MS);
    return () => clearTimeout(id);
  }, [msgs, endSession]);
  useEffect(() => {
    if (focus && msgs) document.getElementById(`m-${focus}`)?.scrollIntoView?.({ block: 'center' });
    else end.current?.scrollIntoView?.({ block: 'end' });
  }, [msgs, busy, focus]);
  const toggleListen = async () => { const s = { ...settings, justListen: !justListen }; await vault.put('settings', 'main', s); onSettings(s); };

  const save = useCallback(async (m: Message) => { await vault.put('messages', m.id, m); setMsgs((cur) => [...(cur ?? []), m]); }, [vault]);

  async function send() {
    const t = text.trim();
    if (!t || busy || !msgs) return;
    setBusy(true); setErr('');
    const now = new Date();
    const mine: Message = { id: rid(), day: dayOf(now), topic, createdAt: now.toISOString(), role: 'user', text: t, source: 'typed' };
    try {
      const history = msgs.filter((m) => m.topic === topic);
      // Search first, so the new message can't find itself.
      const memory = await searchMemory(vault, creds, t, { exclude: new Set(history.map((m) => m.id)), now }).catch(() => []);
      const r = await respond(creds, history, t, { justListen, detect: settings.detection !== false, booster: booster?.status === 'open' ? boosterContext(history.find((m) => m.role === 'void')) : undefined, memory, today: dayOf(now), therapy: profile.therapy });
      mine.flags = r.flags;
      await save(mine); setText('');
      await save({ id: rid(), day: dayOf(new Date()), topic, createdAt: new Date().toISOString(), role: 'void', text: r.text, source: 'typed', flags: r.heavy ? { ...NO_FLAGS, heavy: true } : undefined });
      if (r.usedAi) void bumpUsage(vault);
      void indexMessage(vault, creds, mine); // best effort, in the background
      // Cards while the user is still here: after a long message, or every 3 messages. Background, so the chat never waits.
      void pendingMessages(vault, topic).then((p) => { if (cardRunDue(p)) endSession(topic); });
    } catch (e) {
      // Never lose what the user typed: the draft stays in the box.
      setErr(e instanceof ProviderError || e instanceof JobFailed ? e.message : "Void couldn't do that right now. Your words are still in the box.");
    } finally { setBusy(false); }
  }

  /** One AI call; the result is only a draft on screen until the user saves it. */
  async function onAudio(file: File, seconds: number | null, source: 'voice' | 'file') {
    setErr('');
    const ok = checkAudio(file, settings.provider, seconds);
    if (!ok.ok) { setErr(ok.message); return; }
    setVoiceBusy('transcribing');
    try {
      const d = await transcribe(creds, file, { mime: ok.mime, uploadName: ok.uploadName, group, source });
      void bumpUsage(vault);
      setDraft(d);
    } catch (e) {
      setErr(e instanceof ProviderError ? e.message : "Void couldn't write out this voice note. Try again in a moment.");
    } finally { setVoiceBusy(''); }
  }

  async function saveVoice(d: Draft, keepOthers: boolean) {
    setVoiceBusy('saving'); setErr('');
    try {
      const { mine, reply } = await confirmVoice(vault, d, { topic, keepOthers });
      setMsgs((cur) => [...(cur ?? []), mine, ...(reply ? [reply] : [])]); setDraft(null);
      void indexMessage(vault, creds, mine); // best effort, in the background
      endSession(topic); // a confirmed voice note gets its card run straight away
    } catch { setErr("Void couldn't save this. Your transcript is still here."); }
    finally { setVoiceBusy(''); }
  }

  const voiceOn = canTranscribe(settings.provider);
  const dropProps = voiceOn ? {
    onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } },
    onDragLeave: (e: React.DragEvent) => { if (e.currentTarget === e.target) setDragging(false); },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault(); setDragging(false);
      const f = e.dataTransfer.files?.[0];
      if (!f || draft || voiceBusy || busy) return;
      void audioSeconds(f).then((s) => onAudio(f, s, 'file'));
    },
  } : {};

  if (!msgs) return null;
  const hello = profile.therapy === 'yes' ? "Hi. I'm here to help you get your thoughts in order between sessions."
    : profile.therapy === 'never' ? "Hi. This is a quiet place to find words for what's going on." : "Hi. This is a quiet place to sort out what's on your mind.";

  return (
    <div className={`talk ${dragging ? 'dropping' : ''}`} {...dropProps}>
      <div className="row spread">
        <h1>Talk</h1>
        <div className="row">
          <label className="check small" title="Void only acknowledges and asks nothing"><input type="checkbox" checked={justListen} onChange={toggleListen} /><span>Just listen</span></label>
          <button className="link" onClick={() => setBadMoment(!badMoment)}>I'm having a bad moment</button>
          <button className="link" onClick={() => setLowTap(`tap-${Date.now()}`)}>I'm low</button>
          <button className="link" onClick={() => { endSession(topic); setTopic(newTopic()); setErr(''); }}>Start a new topic</button>
        </div>
      </div>
      <FollowUps vault={vault} />
      {booster && <BoosterBar vault={vault} creds={creds} booster={booster} canFinish={(msgs ?? []).some((m) => m.topic === topic && m.role === 'user')} onMessage={(m) => setMsgs((cur) => [...(cur ?? []), m])} onClosed={() => void activeBooster(vault, topic).then(setBooster)} />}
      {spiral && lastUser && <WinFlash vault={vault} messageId={lastUser.id} />}
      {(badMoment || spiral) && <HelpCard vault={vault} onClose={() => { setBadMoment(false); if (lastUser) setHushed(lastUser.id); }} />}
      {lowNoticed && lastUser && <ReachOut key={lastUser.id} vault={vault} trigger="low-mood" causeKey={lastUser.id} goSettings={goSettings} onDone={() => setLowHushed(lastUser.id)} />}
      {lowTap && <ReachOut key={lowTap} vault={vault} trigger="tap" causeKey={lowTap} goSettings={goSettings} onDone={() => setLowTap(null)} />}
      <CardTray vault={vault} creds={hasKey ? creds : null} />
      <StorySoFar vault={vault} />
      <div className="thread stack" aria-live="polite">
        <div className="bubble"><b className="muted small">Void</b><p>{hello}</p></div>
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          return <div key={m.id}>
            {(!prev || prev.day !== m.day) && <div className="daymark small muted">{m.day === dayOf(new Date()) ? 'Today' : m.day}</div>}
            {prev && prev.topic !== m.topic && <div className="daymark small muted">New topic</div>}
            <div id={`m-${m.id}`} className={`bubble ${m.role === 'user' ? 'you' : ''} ${focus === m.id ? 'focused' : ''}`}><b className="muted small">{m.role === 'user' ? 'You' : 'Void'}</b><p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p></div>
            {m.id === lastMoment && <MomentNudge vault={vault} creds={hasKey ? creds : null} messageId={m.id} />}
            {m.role === 'void' && m.flags?.heavy && <Offer people={people} goSettings={goSettings} />}
          </div>;
        })}
        {busy && <div className="muted small" role="status">Void is thinking…</div>}
        {voiceBusy === 'transcribing' && <div className="muted small" role="status">Writing out your voice note…</div>}
        {draft && <VoiceDraft draft={draft} saving={voiceBusy === 'saving'} onSave={(d, k) => void saveVoice(d, k)} onDiscard={() => setDraft(null)} />}
        <div ref={end} />
      </div>
      {!hasKey
        ? <div className="notice stack"><div>Connect your AI key first, so Void can reply.</div><button className="primary" onClick={goSettings}>Add my key</button></div>
        : <div className="composer stack">
          {err && <div className="err small" role="alert">{err}</div>}
          {dragging && <div className="notice small">Drop the audio here</div>}
          <textarea aria-label="Write to Void" rows={3} placeholder={justListen ? 'Say whatever is on your mind. Void will just listen.' : 'What is on your mind?'} value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
          <div className="row spread"><span className="small muted">Enter to send, Shift+Enter for a new line</span>
            <button className="primary" disabled={!text.trim() || busy} onClick={() => void send()}>Send</button></div>
          {voiceOn
            ? <VoiceBar disabled={busy || !!voiceBusy || !!draft} group={group} onGroup={setGroup} onAudio={(f, s, src) => void onAudio(f, s, src)} onError={setErr} />
            : <div className="small muted">Voice notes need an OpenAI or Google key. <button className="link small" onClick={goSettings}>Change in Settings</button></div>}
        </div>}
    </div>
  );
}

/** After a heavy moment: the user's own people, drafted and ready. No helplines. */
function Offer({ people, goSettings }: { people: People; goSettings: () => void }) {
  const items: [string, Person][] = [];
  if (people.safe) items.push([`Talk to ${people.safe.name}`, people.safe]);
  if (people.therapist) items.push([`Message ${people.therapist.name}`, people.therapist]);
  return <div className="row" style={{ margin: '8px 0 0' }}>
    {items.map(([label, p]) => {
      const url = whatsappUrl(p);
      return url ? <a key={label} className="btn primary" href={url} target="_blank" rel="noreferrer noopener">{label}</a>
        : <button key={label} onClick={() => void navigator.clipboard?.writeText(p.message)} title={`Copies the message. Number: ${p.contact || 'not saved'}`}>{label} (copy message)</button>;
    })}
    {!items.length && <button onClick={goSettings}>Add someone you trust</button>}
  </div>;
}
