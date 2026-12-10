import { useRef, useState } from 'react';
import { useEffect } from 'react';
import type { People, Person, Profile, Settings } from '../lib/types';
import { DEFAULT_SAFE_MESSAGE, DEFAULT_THERAPIST_MESSAGE } from '../lib/people';
import { usageThisMonth } from '../lib/usage';
import { backupFileName, deleteEverything, makeBackup, type Vault } from '../lib/store';
import { MODELS, PROVIDERS, checkKey, isReady, maskKey, type ProviderId } from '../lib/providers';
import { ProviderHelp } from './ProviderHelp';
import { OllamaModel } from './OllamaModel';
import { applyPrefs, readPref, writePref } from '../lib/prefs';
import { pingSettings } from '../lib/pings';

interface Props { vault: Vault; profile: Profile; settings: Settings; people: People; onPeople: (p: People) => void; onSettings: (s: Settings) => void; onWiped: () => void }

export function SettingsView({ vault, settings, people, onPeople, onSettings, onWiped }: Props) {
  const save = async (s: Settings) => { await vault.put('settings', 'main', s); onSettings(s); };
  return (
    <div className="stack">
      <h1>Settings</h1>
      <KeySection settings={settings} save={save} />
      <UsageSection vault={vault} />
      <DetectionSection settings={settings} save={save} />
      <CheckInSection settings={settings} save={save} />
      <PingSection settings={settings} save={save} />
      <PeopleSection vault={vault} people={people} onPeople={onPeople} />
      <LockSection settings={settings} save={save} />
      <BackupSection vault={vault} settings={settings} save={save} />
      <LookSection />
      <PrivacySection />
      <DeleteSection onWiped={onWiped} />
    </div>
  );
}

function KeySection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const [editing, setEditing] = useState(!isReady(settings.provider, settings.apiKey));
  const [provider, setProvider] = useState<ProviderId>(settings.provider);
  const [key, setKey] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [good, setGood] = useState(false);
  async function check() {
    setBusy(true); setMsg(''); const r = await checkKey(provider, key); setBusy(false);
    if (r.ok) { await save({ ...settings, provider, apiKey: key.trim() }); setGood(true); setMsg(PROVIDERS[provider].needsKey ? 'Your key works and is saved.' : 'Ollama is ready and saved.'); setEditing(false); setKey(''); }
    else { setGood(false); setMsg(r.message); }
  }
  return <section><h2>Your AI</h2>
    {!editing ? <div className="row spread"><span>{PROVIDERS[settings.provider].name}{PROVIDERS[settings.provider].needsKey ? <>: <code>{maskKey(settings.apiKey)}</code></> : settings.provider === 'ollama' && <>: <code>{settings.apiKey || MODELS.ollama.chat}</code></>}</span><button onClick={() => { setEditing(true); setMsg(''); }}>Change</button></div>
      : <div className="stack">
        <select aria-label="Provider" value={provider} onChange={(e) => { setProvider(e.target.value as ProviderId); setKey(''); }}>
          {Object.values(PROVIDERS).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="small muted">{PROVIDERS[provider].blurb}</div>
        <ProviderHelp provider={provider} />
        {provider === 'ollama' && <OllamaModel value={key} onChange={setKey} />}
        {PROVIDERS[provider].needsKey && <input type="password" aria-label="Your key" placeholder="Paste your key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />}
        <div className="row"><button className="primary" disabled={(PROVIDERS[provider].needsKey && !key.trim()) || busy} onClick={check}>{busy ? 'Checking…' : 'Check and save'}</button>
          {isReady(settings.provider, settings.apiKey) && <button className="link" onClick={() => { setEditing(false); setMsg(''); }}>Cancel</button>}</div>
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
      <li>Your words and voice notes go straight from this computer to your AI provider, using your key. Nowhere else. With Ollama they never leave this computer.</li>
      <li>Nothing goes to the people who built Void. There is no Void server, no account, no tracking and no analytics.</li>
      <li>Everything saved here is scrambled with your passphrase. We can't read it, and we can't reset the passphrase.</li>
      <li>Your provider has its own rules. On paid plans of OpenAI, Claude and Google your text is not used for training, but it can be logged for up to about 30 days to catch abuse. On Google's free plan, Google may use and read your text.</li>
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

function UsageSection({ vault }: { vault: Vault }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { usageThisMonth(vault).then(setN); }, [vault]);
  return <section><h2>AI use this month</h2><p className="small muted">{n === null ? '' : `Void has asked your AI provider for about ${n} replies this month.`} Exact prices change, so none are shown. Your provider's page has the real bill.</p></section>;
}

function PeopleSection({ vault, people, onPeople }: { vault: Vault; people: People; onPeople: (p: People) => void }) {
  const save = async (p: People) => { await vault.put('people', 'main', p); onPeople(p); };
  return <section><h2>Your people</h2>
    <p className="small muted">When things feel heavy, Void offers these two, with a message ready to send. Stored only on this device.</p>
    <PersonForm title="Safe-space person" person={people.safe} fallback={DEFAULT_SAFE_MESSAGE} onSave={(p) => save({ ...people, safe: p })} onClear={() => save({ ...people, safe: undefined })} />
    <PersonForm title="Therapist" person={people.therapist} fallback={DEFAULT_THERAPIST_MESSAGE} onSave={(p) => save({ ...people, therapist: p })} onClear={() => save({ ...people, therapist: undefined })} />
  </section>;
}

function PersonForm({ title, person, fallback, onSave, onClear }: { title: string; person?: Person; fallback: string; onSave: (p: Person) => void; onClear: () => void }) {
  const [name, setName] = useState(person?.name ?? ''); const [contact, setContact] = useState(person?.contact ?? ''); const [message, setMessage] = useState(person?.message ?? fallback);
  const [saved, setSaved] = useState(false);
  return <div className="item stack"><b>{title}</b>
    <input type="text" aria-label={`${title} name`} placeholder="Name" value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} />
    <input type="text" aria-label={`${title} WhatsApp or phone number`} placeholder="WhatsApp or phone number, with country code" value={contact} onChange={(e) => { setContact(e.target.value); setSaved(false); }} />
    <input type="text" aria-label={`${title} message`} value={message} onChange={(e) => { setMessage(e.target.value); setSaved(false); }} />
    <div className="row"><button className="primary" disabled={!name.trim()} onClick={() => { onSave({ name: name.trim(), contact: contact.trim(), message: message.trim() || fallback }); setSaved(true); }}>Save</button>
      {person && <button className="link" onClick={() => { onClear(); setName(''); setContact(''); setMessage(fallback); }}>Remove</button>}
      <span className="small ok" aria-live="polite">{saved ? 'Saved' : ''}</span></div></div>;
}

function DetectionSection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const on = settings.detection !== false;
  return <section><h2>Gentle help</h2>
    <label className="check"><input type="checkbox" checked={on} onChange={() => void save({ ...settings, detection: !on })} />
      <span>Notice when I'm overthinking or feeling low, so Void can offer something gentle</span></label>
    <p className="small muted">Void never tells you it noticed, and never puts a label on you. Turn this off and Void stops looking for it.</p>
  </section>;
}

function PingSection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const cfg = pingSettings(settings);
  const [note, setNote] = useState('');
  const set = (p: Partial<NonNullable<Settings['pings']>>) => save({ ...settings, pings: { ...settings.pings, ...p } });
  const toggle = async (on: boolean) => {
    if (on && typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission();
    if (on && (typeof Notification === 'undefined' || Notification.permission !== 'granted')) { setNote('Chrome is blocking notifications for Void. Allow them in the site settings, then switch this on again.'); return; }
    setNote(''); await set({ on });
  };
  return <section><h2>Pings</h2>
    <label className="row small"><input type="checkbox" aria-label="Let Void ping me" checked={cfg.on} onChange={(e) => void toggle(e.target.checked)} />
      <span>Now and then, tell me when Void has something it wants to talk about.</span></label>
    <p className="small muted">Pings only come while Void is open in Chrome. Void has no server, so it can't reach you when the tab is closed.</p>
    {note && <p className="small" role="status">{note}</p>}
    {cfg.on && <>
      <label className="row small"><span>Between</span>
        <input type="number" aria-label="Earliest hour" min={0} max={22} value={cfg.startHour} style={{ width: '4em' }} onChange={(e) => void set({ startHour: Math.min(cfg.endHour - 1, Math.max(0, Math.round(Number(e.target.value)) || 10)) })} />
        <span>and</span>
        <input type="number" aria-label="Latest hour" min={1} max={24} value={cfg.endHour} style={{ width: '4em' }} onChange={(e) => void set({ endHour: Math.min(24, Math.max(cfg.startHour + 1, Math.round(Number(e.target.value)) || 21)) })} />
        <span>o'clock</span></label>
      <label className="row small"><span>No more than one every</span>
        <input type="number" aria-label="Days between pings" min={1} max={30} value={cfg.gapDays} style={{ width: '4em' }} onChange={(e) => void set({ gapDays: Math.min(30, Math.max(1, Math.round(Number(e.target.value)) || 3)) })} />
        <span>days. If you ignore one, the wait doubles. After 3 ignored in a row, pings stop until you open Void.</span></label>
    </>}
  </section>;
}

function CheckInSection({ settings, save }: { settings: Settings; save: (s: Settings) => Promise<void> }) {
  const days = settings.boosterDays ?? 14;
  return <section><h2>Check-ins</h2>
    <label className="row small"><span>When you come back after</span>
      <input type="number" aria-label="Days away before a check-in" min={7} max={60} value={days} style={{ width: '5em' }}
        onChange={(e) => void save({ ...settings, boosterDays: Math.min(60, Math.max(7, Math.round(Number(e.target.value)) || 14)) })} />
      <span>days away, Void opens with a short check-in about what you were dealing with.</span></label>
  </section>;
}
