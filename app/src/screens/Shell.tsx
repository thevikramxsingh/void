import { useEffect, useState } from 'react';
import { DEMO } from '../lib/demo';
import type { People, Profile, Settings } from '../lib/types';
import type { Vault } from '../lib/store';
import { SettingsView } from './SettingsView';
import { Talk } from './Talk';
import { Board } from './Board';
import { BriefView } from './Brief';
import { ChaptersView } from './Chapters';
import { FeelBetterCoping } from './Coping';
import { WinsSection } from './Wins';
import { HabitsSection } from './Habits';
import { FeelingRow } from './ReachOut';
import { TherapistsSection } from './Therapists';
import { SessionsSection } from './Sessions';
import { RecordsSection } from './Records';
import { PreferencesSection } from './Preferences';
import { isReady } from '../lib/providers';
import { appOpened, pingTapped, pingTick, PING_TEXT } from '../lib/pings';

type View = 'talk' | 'board' | 'chapters' | 'feel' | 'therapy' | 'settings';
const NAV: [View, string][] = [['talk', 'Talk'], ['board', 'Board'], ['chapters', 'Chapters'], ['feel', 'Feel better'], ['therapy', 'Therapy'], ['settings', 'Settings']];

interface RealProps { demo?: false; vault: Vault; profile: Profile; settings: Settings; onLock: () => void; onSettings: (s: Settings) => void; onWiped: () => void }
interface DemoProps { demo: true; onExit: () => void }

const WEEK = 7 * 24 * 3600 * 1000;

export function Shell(props: RealProps | DemoProps) {
  const [view, setView] = useState<View>('talk');
  const [hideBackup, setHideBackup] = useState(false);
  const [people, setPeople] = useState<People>({});
  const [focus, setFocus] = useState<string | null>(null); // a message opened from a card's sources
  const demo = props.demo === true;
  const real = props.demo ? null : props;
  useEffect(() => { if (real) real.vault.get<People>('people', 'main').then((p) => setPeople(p ?? {})); }, [real?.vault]); // eslint-disable-line react-hooks/exhaustive-deps
  // Pings (F21): checked once a minute while Void is open. A notification can only be shown while the app is running (decision C52).
  useEffect(() => {
    if (!real) return;
    const v = real.vault; let live = true;
    void appOpened(v);
    const tick = async () => {
      if (!live || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const s = (await v.get<Settings>('settings', 'main')) ?? real.settings;
      if ((await pingTick(v, s)) === 'fire') {
        const n = new Notification('Void', { body: PING_TEXT, silent: true });
        n.onclick = () => { window.focus(); setView('talk'); void pingTapped(v); n.close(); };
      }
    };
    const id = window.setInterval(() => void tick(), 60_000); void tick();
    return () => { live = false; window.clearInterval(id); };
  }, [real?.vault]); // eslint-disable-line react-hooks/exhaustive-deps
  const needsBackup = !!real && real.settings.backupReminder && !hideBackup &&
    Date.now() - new Date(real.settings.lastBackupAt ?? real.profile.createdAt).getTime() > WEEK;

  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand">VOID</div>
        {NAV.map(([v, l]) => <button key={v} className="nav" aria-current={view === v ? 'page' : undefined} onClick={() => { setFocus(null); setView(v); }}>{l}</button>)}
        <div className="grow" />
        <button className="nav" onClick={() => setView('settings')} title="Your safe-space person and therapist">Talk to my people</button>
        {real && <button className="nav" onClick={real.onLock}>Lock now</button>}
      </nav>
      <div className="right">
        {demo && <div className="banner"><span>This is a sample. Add your key to start yours.</span>
          <button onClick={(props as DemoProps).onExit}>Leave the sample</button></div>}
        {real && !isReady(real.settings.provider, real.settings.apiKey) && <div className="banner"><span>Void needs your AI key before it can talk.</span><button onClick={() => setView('settings')}>Add my key</button></div>}
        {needsBackup && <div className="banner"><span>It's been a week. Save a backup so a cleared browser can't take your story.</span>
          <button onClick={() => setView('settings')}>Save a backup</button><button className="link" onClick={() => setHideBackup(true)}>Not now</button></div>}
        <main className="main"><div className={`inner fade ${view === 'talk' ? 'wide-inner' : view === 'board' && !demo ? 'board-inner' : ''}`} key={view}>
          {view === 'settings'
            ? (real ? <SettingsView {...real} people={people} onPeople={setPeople} /> : <Sample title="Settings" body="Your key, lock, backup and delete options live here. They're switched off in the sample so nothing real can be changed." />)
            : demo ? <DemoView view={view} /> : <RealView view={view} real={real!} people={people} goSettings={() => setView('settings')} focus={focus}
              openMessage={(id) => { setFocus(id); setView('talk'); }} />}
        </div></main>
      </div>
    </div>
  );
}

function Sample({ title, body }: { title: string; body: string }) { return <><h1>{title}</h1><p className="muted">{body}</p></>; }

const COMING: Record<string, string> = {
  board: 'Your cards and the lines between them will show up here once you start talking.',
  chapters: 'Chapters of your story will show up here as Void learns what matters most to you.',
  feel: 'Coping ideas, wins and your daily habits will live here.',
  therapy: 'Your therapists, sessions and records will live here.',
};

function RealView({ view, real, people, goSettings, focus, openMessage }: { view: Exclude<View, 'settings'>; real: RealProps; people: People; goSettings: () => void; focus: string | null; openMessage: (id: string) => void }) {
  if (view === 'talk') return <Talk vault={real.vault} settings={real.settings} profile={real.profile} people={people} goSettings={goSettings} onSettings={real.onSettings} focus={focus} />;
  if (view === 'board') {
    const creds = isReady(real.settings.provider, real.settings.apiKey) ? { provider: real.settings.provider, apiKey: real.settings.apiKey } : null;
    return <Board vault={real.vault} creds={creds} onOpenMessage={openMessage} />;
  }
  if (view === 'feel') return <><h1>Feel better</h1><FeelingRow vault={real.vault} goSettings={goSettings} /><HabitsSection vault={real.vault} /><FeelBetterCoping vault={real.vault} /><WinsSection vault={real.vault} /></>;
  if (view === 'chapters') {
    const creds = isReady(real.settings.provider, real.settings.apiKey) ? { provider: real.settings.provider, apiKey: real.settings.apiKey } : null;
    return <ChaptersView vault={real.vault} creds={creds} onOpenMessage={openMessage} />;
  }
  if (view === 'therapy') {
    const creds = isReady(real.settings.provider, real.settings.apiKey) ? { provider: real.settings.provider, apiKey: real.settings.apiKey } : null;
    return <><h1>Therapy</h1><TherapistsSection vault={real.vault} /><SessionsSection vault={real.vault} /><PreferencesSection vault={real.vault} /><RecordsSection vault={real.vault} /><BriefView vault={real.vault} creds={creds} /></>;
  }
  return <><h1>{NAV.find(([v]) => v === view)![1]}</h1><p className="muted">{COMING[view]}</p><p className="small muted">This part is built in a later step.</p></>;
}

function DemoView({ view }: { view: Exclude<View, 'settings'> }) {
  const d = DEMO;
  if (view === 'talk') return <><h1>Talk</h1><div className="stack">{d.chat.map((m, i) =>
    <div key={i} className={`bubble ${m.from === 'you' ? 'you' : ''}`}><b className="muted small">{m.from === 'you' ? d.name : 'Void'}</b><p>{m.text}</p></div>)}</div></>;
  if (view === 'board') return <><h1>Board</h1>{d.cards.map((c) => <div className="item" key={c.title}><h3>{c.title}</h3><p>{c.summary}</p><ul className="small muted">{c.points.map((p) => <li key={p}>{p}</li>)}</ul></div>)}
    <h2>Threads</h2>{d.threads.map((t) => <div className="item" key={t.label}><h3>{t.label}</h3><p className="small muted">{t.between.join('  ↔  ')}</p></div>)}</>;
  if (view === 'chapters') return <><h1>Chapters</h1>{d.chapters.map((c) => <div className="item" key={c.name}><h3>{c.name}</h3><p className="small muted">{c.episodes.join(' · ')}</p></div>)}</>;
  if (view === 'therapy') return <><h1>Therapy</h1><div className="item"><h3>Brief, version 1</h3><p>{d.brief}</p></div></>;
  return <><h1>Feel better</h1><p className="muted">Coping ideas, wins and habits would show here once you've been talking for a while.</p></>;
}
