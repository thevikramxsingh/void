import { useState } from 'react';
import { WrongPassphrase, unlockVault, type Vault } from '../lib/store';

export function Unlock({ onDone, onRestore, onFresh }: { onDone: (v: Vault) => void; onRestore: () => void; onFresh: () => void }) {
  const [pass, setPass] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false); const [sure, setSure] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { onDone(await unlockVault(pass)); }
    catch (x) { setErr(x instanceof WrongPassphrase ? "That isn't right. Try again." : 'Something went wrong. Try again.'); setBusy(false); }
  }
  return (
    <div className="center"><form className="card stack fade" onSubmit={go}>
      <h1>Welcome back.</h1>
      <input type="password" aria-label="Passphrase" placeholder="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="current-password" />
      {err && <div className="err" role="alert">{err}</div>}
      <button className="primary wide" disabled={!pass || busy}>{busy ? 'Opening…' : 'Open'}</button>
      {!forgot
        ? <button type="button" className="link" onClick={() => setForgot(true)}>I forgot my passphrase</button>
        : <div className="notice stack small">
            <div>Your data can't be opened without it. That's how it stays private. You have two choices.</div>
            {!sure
              ? <div className="row"><button type="button" onClick={onRestore}>Restore from a backup</button><button type="button" className="danger" onClick={() => setSure(true)}>Start fresh</button></div>
              : <div className="stack"><div>This erases everything saved on this computer. It can't be undone.</div>
                  <div className="row"><button type="button" className="danger" onClick={onFresh}>Yes, erase it</button><button type="button" onClick={() => setSure(false)}>Cancel</button></div></div>}
          </div>}
    </form></div>
  );
}
