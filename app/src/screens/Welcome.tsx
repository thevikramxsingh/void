import { useRef, useState } from 'react';
import { PROVIDERS, checkKey, type ProviderId } from '../lib/providers';
import { passphraseStrength } from '../lib/passphrase';
import { BadBackupFile, WrongPassphrase, parseBackup, restoreBackup, createVault, type Vault } from '../lib/store';
import type { Profile, Settings, TherapyStatus } from '../lib/types';
import { DEFAULT_LOCK_MINUTES } from '../lib/types';

type Step = 'intro' | 'age' | 'under' | 'pass' | 'therapy' | 'key' | 'promise' | 'restore';

export function Welcome({ onDone, onDemo, startAt = 'intro' }: { onDone: (v: Vault) => void; onDemo: () => void; startAt?: Step }) {
  const [step, setStep] = useState<Step>(startAt);
  const [adult, setAdult] = useState(false);
  const [pass, setPass] = useState(''); const [pass2, setPass2] = useState('');
  const [therapy, setTherapy] = useState<TherapyStatus | null>(null);
  const [provider, setProvider] = useState<ProviderId>('gemini');
  const [apiKey, setApiKey] = useState(''); const [keyOk, setKeyOk] = useState(false);
  const [keyMsg, setKeyMsg] = useState(''); const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');

  const back = (to: Step) => <button className="link" onClick={() => { setErr(''); setStep(to); }}>Back</button>;

  async function finish() {
    setBusy(true); setErr('');
    try {
      const v = await createVault(pass);
      const profile: Profile = { adultConfirmed: true, therapy: therapy ?? 'not-now', createdAt: new Date().toISOString() };
      const settings: Settings = { provider, apiKey: keyOk ? apiKey.trim() : '', lockMinutes: DEFAULT_LOCK_MINUTES, backupReminder: true };
      await v.put('profile', 'me', profile); await v.put('settings', 'main', settings);
      onDone(v);
    } catch { setErr("Something went wrong saving on this device. Nothing was lost. Try again."); setBusy(false); }
  }

  async function runCheck() {
    setChecking(true); setKeyMsg('');
    const r = await checkKey(provider, apiKey);
    setChecking(false);
    if (r.ok) { setKeyOk(true); setKeyMsg('Your key works.'); } else { setKeyOk(false); setKeyMsg(r.message); }
  }

  const strength = passphraseStrength(pass);
  const passReady = pass.length >= 8 && pass === pass2;

  if (step === 'restore') return <Restore onBack={() => setStep('intro')} onDone={onDone} />;

  return (
    <div className="center"><div className="card stack fade" key={step}>
      {step === 'intro' && <>
        <h1>A calm place to start.</h1>
        <p>Void sits beside therapy. You talk, it asks small questions, and it keeps your story in one place so you never have to start from zero.</p>
        <p className="muted">Everything stays on this computer. Nobody who built Void can see it.</p>
        <button className="primary wide" onClick={() => setStep('age')}>Get started</button>
        <button className="wide" onClick={onDemo}>Look around first</button>
        <div><button className="link" onClick={() => setStep('restore')}>Restore from a backup</button></div>
      </>}

      {step === 'age' && <>
        <h1>Are you 18 or older?</h1>
        <p className="muted">Void is made for adults.</p>
        <button className="primary wide" onClick={() => { setAdult(true); setStep('pass'); }}>Yes, I'm 18 or older</button>
        <button className="wide" onClick={() => setStep('under')}>No</button>
        {back('intro')}
      </>}

      {step === 'under' && <>
        <h1>Thanks for being honest.</h1>
        <p>Void is for adults, so it isn't the right place for you yet. If something is weighing on you, a parent, a teacher or a school counsellor is a good person to start with.</p>
        {back('age')}
      </>}

      {step === 'pass' && <>
        <h1>Choose a passphrase.</h1>
        <p>It locks Void, and it scrambles everything you save. A few words together is easier to remember and harder to guess.</p>
        <div className="notice small">Nobody can reset this for you, not even us. If you forget it, your data can't be opened. A backup file needs the same passphrase.</div>
        <input type="password" aria-label="Passphrase" placeholder="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
        <div className="meter" aria-hidden>{[1, 2, 3].map((n) => <i key={n} className={strength.level >= n ? 'on' : ''} />)}</div>
        <div className="small muted" aria-live="polite">{strength.label}</div>
        <input type="password" aria-label="Type it again" placeholder="Type it again" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
        {pass2 && pass !== pass2 && <div className="small err">These two don't match yet.</div>}
        <label className="check"><input type="checkbox" checked={adult} readOnly disabled /> <span className="small muted">You confirmed you're 18 or older.</span></label>
        <button className="primary wide" disabled={!passReady} onClick={() => setStep('therapy')}>Continue</button>
        {back('age')}
      </>}

      {step === 'therapy' && <>
        <h1>Are you seeing a therapist?</h1>
        <p className="muted">This only changes a few words. Void works either way.</p>
        {([['yes', 'Yes'], ['not-now', 'Not right now'], ['never', 'Never have']] as const).map(([v, l]) =>
          <button key={v} className="choice" aria-pressed={therapy === v} onClick={() => setTherapy(v)}>{l}</button>)}
        <button className="primary wide" disabled={!therapy} onClick={() => setStep('key')}>Continue</button>
        {back('pass')}
      </>}

      {step === 'key' && <>
        <h1>Connect your AI.</h1>
        <p>Void talks through an AI account that belongs to you. Your key goes only to that provider, from this computer.</p>
        <div className="row">{(Object.values(PROVIDERS)).map((p) =>
          <button key={p.id} className="choice" style={{ flex: 1 }} aria-pressed={provider === p.id} onClick={() => { setProvider(p.id); setKeyOk(false); setKeyMsg(''); }}>
            {p.name}{p.id === 'gemini' ? ' (recommended)' : ''}<div className="small muted">{p.blurb}</div></button>)}</div>
        <ol className="steps">
          <li><a href={PROVIDERS[provider].keyUrl} target="_blank" rel="noreferrer noopener">Open {PROVIDERS[provider].name}'s key page</a> in a new tab.</li>
          <li>Sign in, then press the button that creates a new key.</li>
          <li>Copy the key and paste it below. {PROVIDERS[provider].hint}.</li>
        </ol>
        {provider === 'gemini' && <div className="notice small">On Google's free plan, Google may use what you write to improve its products. For more privacy, turn on billing in Google AI Studio, or use an OpenAI key.</div>}
        <input type="password" aria-label="Your key" placeholder="Paste your key" value={apiKey} onChange={(e) => { setApiKey(e.target.value); setKeyOk(false); setKeyMsg(''); }} autoComplete="off" spellCheck={false} />
        <div className={`small ${keyOk ? 'ok' : 'err'}`} aria-live="polite">{keyMsg}</div>
        {keyOk
          ? <button className="primary wide" onClick={() => setStep('promise')}>Continue</button>
          : <button className="primary wide" disabled={!apiKey.trim() || checking} onClick={runCheck}>{checking ? 'Checking…' : 'Check my key'}</button>}
        <button className="wide" onClick={() => { setApiKey(''); setKeyOk(false); setStep('promise'); }}>I'll do this later</button>
        {back('therapy')}
      </>}

      {step === 'promise' && <>
        <h1>Here's our promise.</h1>
        <div className="notice stack">
          <div><b>Yours alone.</b> Everything is saved on this computer, scrambled with your passphrase.</div>
          <div><b>Nothing sent to us.</b> There is no Void server. Words only go to your own AI account.</div>
          <div><b>You're in charge.</b> You can lock it, back it up, and delete everything in one tap.</div>
        </div>
        {err && <div className="err">{err}</div>}
        <button className="primary wide" disabled={busy} onClick={finish}>{busy ? 'Setting up…' : 'Start'}</button>
        {back('key')}
      </>}
    </div></div>
  );
}

function Restore({ onBack, onDone }: { onBack: () => void; onDone: (v: Vault) => void }) {
  const [text, setText] = useState(''); const [name, setName] = useState('');
  const [pass, setPass] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  async function go() {
    setBusy(true); setErr('');
    try { onDone(await restoreBackup(parseBackup(text), pass)); }
    catch (e) {
      setErr(e instanceof WrongPassphrase ? "That passphrase doesn't open this backup. Use the one you had when you saved it."
        : e instanceof BadBackupFile ? "That doesn't look like a Void backup file." : 'Something went wrong. Nothing was changed.');
      setBusy(false);
    }
  }
  return (
    <div className="center"><div className="card stack fade">
      <h1>Restore from a backup.</h1>
      <p className="muted">Pick the .void file you saved. It will replace anything on this computer.</p>
      <input ref={file} type="file" accept=".void,application/json" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setName(f.name); setText(await f.text()); setErr(''); } }} />
      <button className="wide" onClick={() => file.current?.click()}>{name || 'Choose backup file'}</button>
      <input type="password" aria-label="Backup passphrase" placeholder="Passphrase for this backup" value={pass} onChange={(e) => setPass(e.target.value)} />
      {err && <div className="err" role="alert">{err}</div>}
      <button className="primary wide" disabled={!text || !pass || busy} onClick={go}>{busy ? 'Restoring…' : 'Restore'}</button>
      <button className="link" onClick={onBack}>Back</button>
    </div></div>
  );
}
