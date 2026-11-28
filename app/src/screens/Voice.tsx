// F8 screens: the mic button, "Add audio file", and the transcript to confirm.
import { useEffect, useRef, useState } from 'react';
import { ACCEPT, MAX_SECONDS, highlight, type Draft } from '../lib/voice';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Length in seconds, or null if this browser can't read it (no timer: the element always fires one of the two events). */
export function audioSeconds(file: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const done = (v: number | null) => { URL.revokeObjectURL(url); resolve(v); };
    a.preload = 'metadata';
    a.onloadedmetadata = () => done(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => done(null);
    a.src = url;
  });
}

interface BarProps { disabled: boolean; group: boolean; onGroup: (g: boolean) => void; onAudio: (file: File, seconds: number | null, source: 'voice' | 'file') => void; onError: (m: string) => void }

export function VoiceBar({ disabled, group, onGroup, onAudio, onError }: BarProps) {
  const [secs, setSecs] = useState<number | null>(null); // null = not recording
  const rec = useRef<MediaRecorder | null>(null);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (secs === null) return;
    if (secs >= MAX_SECONDS) { rec.current?.stop(); return; }
    const t = setTimeout(() => setSecs((s) => (s === null ? null : s + 1)), 1000);
    return () => clearTimeout(t);
  }, [secs]);
  useEffect(() => () => { if (rec.current?.state === 'recording') rec.current.stop(); }, []);

  async function start() {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { onError('Void needs the microphone to record. Allow it in your browser, or add an audio file instead.'); return; }
    // Chrome and Firefox record webm/opus; Safari records mp4/aac.
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported?.(t));
    const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks: Blob[] = []; const began = Date.now();
    r.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setSecs(null); rec.current = null;
      const mime = (r.mimeType || type || 'audio/webm').split(';')[0];
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      onAudio(new File(chunks, `recording.${ext}`, { type: mime }), Math.min(MAX_SECONDS, Math.round((Date.now() - began) / 1000)), 'voice');
    };
    rec.current = r; r.start(); setSecs(0);
  }

  const recording = secs !== null;
  return (
    <div className="row voicebar">
      <button className={`mic ${recording ? 'on' : ''}`} disabled={disabled && !recording} aria-pressed={recording}
        onClick={() => (recording ? rec.current?.stop() : void start())}>
        {recording ? <>Stop <span className="timer" role="timer">{clock(secs)}</span></> : 'Record a voice note'}
      </button>
      <button disabled={disabled || recording} onClick={() => pick.current?.click()}>Add audio file</button>
      <input ref={pick} type="file" accept={ACCEPT} hidden aria-label="Audio file"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void audioSeconds(f).then((s) => onAudio(f, s, 'file')); }} />
      <label className="check small"><input type="checkbox" checked={group} disabled={recording} onChange={(e) => onGroup(e.target.checked)} /><span>This is from a group chat</span></label>
    </div>
  );
}

interface DraftProps { draft: Draft; saving: boolean; onSave: (d: Draft, keepOthers: boolean) => void; onDiscard: () => void }

export function VoiceDraft({ draft: initial, saving, onSave, onDiscard }: DraftProps) {
  const [d, setD] = useState(initial);
  const [editing, setEditing] = useState<number | null>(null);
  const [keepOthers, setKeepOthers] = useState(false);
  const set = (i: number, patch: Partial<Draft['turns'][number]>) => setD({ ...d, turns: d.turns.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const anyOwn = d.turns.some((t) => t.own && t.text.trim());

  return (
    <section className="voicedraft notice stack" aria-label="Voice note transcript">
      <div className="row spread"><b>Check the transcript</b><span className="small muted">Nothing is saved until you press Save.</span></div>
      {d.unclear.length > 0 && <div className="small" role="note">I couldn't hear parts of this clearly. Please check the transcript.</div>}
      {d.group && <div className="small muted">Tick the parts that are your own words. Only those are used for cards.</div>}
      {d.turns.map((t, i) => (
        <div key={i} className="turn stack">
          {d.group && <label className="check small"><input type="checkbox" checked={t.own} onChange={(e) => set(i, { own: e.target.checked })} />
            <span>My words{t.speaker ? ` (${t.speaker})` : ''}</span></label>}
          {editing === i
            ? <textarea aria-label={`Transcript part ${i + 1}`} rows={4} value={t.text} autoFocus onChange={(e) => set(i, { text: e.target.value })} onBlur={() => setEditing(null)} />
            : <p style={{ whiteSpace: 'pre-wrap' }}>{highlight(t.text, d.unclear).map((s, k) => (s.unclear ? <mark key={k} title="Hard to hear: check this word">{s.text}</mark> : <span key={k}>{s.text}</span>))}
              {' '}<button className="link small" onClick={() => setEditing(i)}>Edit</button></p>}
        </div>
      ))}
      {d.group && <label className="check small"><input type="checkbox" checked={keepOthers} onChange={(e) => setKeepOthers(e.target.checked)} />
        <span>Also keep the other people's words (they are never used for cards)</span></label>}
      <div className="row">
        <button className="primary" disabled={!anyOwn || saving} onClick={() => onSave(d, keepOthers)}>Save transcript</button>
        <button disabled={saving} onClick={onDiscard}>Discard</button>
        {d.group && !anyOwn && <span className="small muted">Tick at least one part as your words.</span>}
      </div>
    </section>
  );
}
