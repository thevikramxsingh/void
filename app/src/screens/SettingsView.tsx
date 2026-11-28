import { useRef, useState } from 'react';
import type { Profile, Settings } from '../lib/types';
import { backupFileName, deleteEverything, makeBackup, type Vault } from '../lib/store';
import { PROVIDERS, checkKey, maskKey, type ProviderId } from '../lib/providers';
import { applyPrefs, readPref, writePref } from '../lib/prefs';

interface Props { vault: Vault; profile: Profile; settings: Settings; onSettings: (s: Settings) => void; onWiped: () => void }

export function SettingsView({ vault, settings, onSettings, onWiped }: Props) {
  const save = async (s: Settings) => { await vault.put('settings', 'main', s); onSettings(s); };
  return (
    <div className="stack">
      <h1>Settings</h1>
      <KeySection settings={settings} save={save} />
      <LockSection settings={settings} save={save} />
      <BackupSection vault={vault} settings={settings} save={save} />
      <LookSection />
      <PrivacySection />
      <DeleteSection onWiped={onWiped} />
    </div>
  );
}

function KeySection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const [editing, setEditing] = useState(!settings.apiKey);
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [key, setKey] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [good, setGood] = useState(false);
  async function check() {
    setBusy(true); setMsg(''); const r = await checkKey(provider, key); setBusy(false);
    if (r.ok) { await save({ ...settings, provider, apiKey: key.trim() }); setGood(true); setMsg('Your key works and is saved.'); setEditing(false); setKey(''); }
    else { setGood(false); setMsg(r.message); }
  }
  return <section><h2>Your AI key</h2>
    {!editing ? <div className="row spread"><span>{PROVIDERS[settings.provider].name}: <code>{maskKey(settings.apiKey)}</code></span><button onClick={() => { setEditing(true); setMsg(''); }}>Change</button></div>
      : <div className="stack">
        <select aria-label="Provider" value={provider} onChange={(e) => setProvider(e.target.value as ProviderId)}>
          {Object.values(PROVIDERS).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="small"><a href={PROVIDERS[provider].keyUrl} target="_blank" rel="noreferrer noopener">Open {PROVIDERS[provider].name}'s key page</a>. {PROVIDERS[provider].hint}.</div>
        {provider === 'gemini' && <div className="notice small">On Google's free plan, Google may use what you write to improve its products. For more privacy, turn on billing in Google AI Studio, or use an OpenAI key.</div>}
        <input type="password" aria-label="Your key" placeholder="Paste your key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
        <div className="row"><button className="primary" disabled={!key.trim() || busy} onClick={check}>{busy ? 'Checking…' : 'Check and save'}</button>
          {settings.apiKey && <button className="link" onClick={() => { setEditing(false); setMsg(''); }}>Cancel</button>}</div>
      </div>}
    <div className={`small ${good ? 'ok' : 'err'}`} aria-live="polite">{msg}</div></section>;
}

function LockSection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  return <section><h2>Lock</h2>
    <label className="row spread"><span>Lock after being idle for</span>
      <select style={{ width: 'auto' }} value={settings.lockMinutes} onChange={(e) => save({ ...settings, lockMinutes: Number(e.target.value) })}>
        {[5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></label></section>;
}

function BackupSection({ vault, settings, save }: { vault: Vault; settings: Settings; save: (s: Settings) => Promise<void> }) {
  const [msg, setMsg] = useState('');
  async function download() {
    const file = await makeBackup(vault);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/octet-stream' }));
    const a = document.createElement('a'); a.href = url; a.download = backupFileName(); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    await save({ ...settings, lastBackupAt: new Date().toISOString() });
    setMsg('Saved. Keep the file somewhere safe. It opens only with your passphrase.');
  }
  return <section><h2>Backup</h2>
    <p className="muted small">Void lives in this browser. If the browser's data is cleared, it's gone, so keep a backup file. {settings.lastBackupAt ? `Last saved ${new Date(settings.lastBackupAt).toLocaleDateString()}.` : 'No backup saved yet.'}</p>
    <div className="row"><button className="primary" onClick={download}>Save a backup</button></div>
    <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={settings.backupReminder} onChange={(e) => save({ ...settings, backupReminder: e.target.checked })} /><span>Remind me weekly</span></label>
    <p className="small muted">To restore, lock Void, choose "I forgot my passphrase", then "Restore from a backup".</p>
    <div className="small ok" aria-live="polite">{msg}</div></section>;
}

function LookSection() {
  const [light, setLight] = useState(readPref('void.theme') === 'light');
  const [large, setLarge] = useState(readPref('void.large') === '1');
  return <section><h2>Look</h2>
    <label className="check"><input type="checkbox" checked={light} onChange={(e) => { setLight(e.target.checked); writePref('void.theme', e.target.checked ? 'light' : 'dark'); applyPrefs(); }} /><span>Light mode</span></label>
    <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={large} onChange={(e) => { setLarge(e.target.checked); writePref('void.large', e.target.checked ? '1' : '0'); applyPrefs(); }} /><span>Larger text</span></label></section>;
}

function PrivacySection() {
  return <section><h2>What leaves my device?</h2>
    <ul className="small">
      <li>Your words and voice notes go straight from this computer to your AI provider, using your key. Nowhere else.</li>
      <li>Nothing goes to the people who built Void. There is no Void server, no account, no tracking and no analytics.</li>
      <li>Everything saved here is scrambled with your passphrase. We can't read it, and we can't reset the passphrase.</li>
      <li>Your provider has its own rules about what it keeps. On Google's free plan, Google may use your text to improve its products.</li>
    </ul></section>;
}

function DeleteSection({ onWiped }: { onWiped: () => void }) {
  const [open, setOpen] = useState(false); const [typed, setTyped] = useState(''); const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return <section><h2>Delete everything</h2>
    {!open ? <button className="danger" onClick={() => setOpen(true)}>Delete everything…</button> :
      <div className="stack"><p>This erases your story, your key and your settings from this computer. It can't be undone. Save a backup first if you might want it back.</p>
        <input ref={ref} type="text" aria-label="Type DELETE to confirm" placeholder="Type DELETE" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        <div className="row"><button className="danger" disabled={typed !== 'DELETE' || busy} onClick={async () => { setBusy(true); await deleteEverything(); onWiped(); }}>{busy ? 'Deleting…' : 'Delete everything'}</button>
          <button onClick={() => { setOpen(false); setTyped(''); }}>Cancel</button></div></div>}</section>;
}
