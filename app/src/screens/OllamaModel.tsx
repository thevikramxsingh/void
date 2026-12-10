// Ollama: pick which of the user's installed models Void talks to. The choice is saved in the place a key would be (there is no secret for Ollama).
import { useEffect, useState } from 'react';
import { listOllamaModels, pickOllamaModel } from '../lib/providers';

export function OllamaModel({ value, onChange }: { value: string; onChange: (model: string) => void }) {
  const [models, setModels] = useState<string[] | null>(null);
  useEffect(() => {
    let live = true;
    void listOllamaModels().then((r) => { if (!live) return; const ms = r.ok ? r.models : []; setModels(ms); if (ms.length) onChange(pickOllamaModel(ms, value)); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!models || !models.length) return null;
  return <label className="stack small"><span>Which model should Void use?</span>
    <select aria-label="Ollama model" value={value} onChange={(e) => onChange(e.target.value)}>{models.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>;
}
