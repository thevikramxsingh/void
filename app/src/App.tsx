import { useCallback, useEffect, useRef, useState } from 'react';
import { Welcome } from './screens/Welcome';
import { Unlock } from './screens/Unlock';
import { Shell } from './screens/Shell';
import { deleteEverything, hasVault, type Vault } from './lib/store';
import type { Profile, Settings } from './lib/types';
import { DEFAULT_LOCK_MINUTES } from './lib/types';
import { applyPrefs } from './lib/prefs';

type Phase =
  | { t: 'boot' } | { t: 'welcome'; restore?: boolean } | { t: 'locked' }
  | { t: 'demo' } | { t: 'open'; vault: Vault; profile: Profile; settings: Settings };

export function App() {
  const [phase, setPhase] = useState<Phase>({ t: 'boot' });
  useEffect(() => { applyPrefs(); hasVault().then((h) => setPhase(h ? { t: 'locked' } : { t: 'welcome' })).catch(() => setPhase({ t: 'welcome' })); }, []);

  const open = useCallback(async (vault: Vault) => {
    const profile = (await vault.get<Profile>('profile', 'me'))!;
    const settings = (await vault.get<Settings>('settings', 'main'))!;
    setPhase({ t: 'open', vault, profile, settings });
  }, []);
  const lock = useCallback(() => { setPhase((p) => { if (p.t === 'open') p.vault.lock(); return p.t === 'open' ? { t: 'locked' } : p; }); }, []);

  // Auto-lock after the user has been idle.
  const minutes = phase.t === 'open' ? phase.settings.lockMinutes : DEFAULT_LOCK_MINUTES;
  const timer = useRef<number>();
  useEffect(() => {
    if (phase.t !== 'open') return;
    const bump = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(lock, minutes * 60_000); };
    const evs = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true })); bump();
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); window.clearTimeout(timer.current); };
  }, [phase.t, minutes, lock]);

  if (phase.t === 'boot') return null;
  if (phase.t === 'welcome') return <Welcome key={String(phase.restore)} startAt={phase.restore ? 'restore' : 'intro'} onDone={open} onDemo={() => setPhase({ t: 'demo' })} />;
  if (phase.t === 'locked') return <Unlock onDone={open} onRestore={() => setPhase({ t: 'welcome', restore: true })} onFresh={async () => { await deleteEverything(); setPhase({ t: 'welcome' }); }} />;
  if (phase.t === 'demo') return <Shell demo onExit={async () => setPhase((await hasVault()) ? { t: 'locked' } : { t: 'welcome' })} />;
  return <Shell vault={phase.vault} profile={phase.profile} settings={phase.settings} onLock={lock}
    onSettings={(s) => setPhase({ ...phase, settings: s })}
    onWiped={() => { applyPrefs(); setPhase({ t: 'welcome' }); }} />;
}
