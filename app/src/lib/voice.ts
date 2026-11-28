// Voice notes (F8): check the audio, transcribe it in one call, and save it only when the user confirms.
import type { Vault } from './store';
import type { Message, VoiceNote, VoiceTurn } from './types';
import { NO_FLAGS } from './types';
import { HEAVY_LINE, localHeavy } from './heavy';
import type { Creds } from './jobs';
import { PROVIDERS, ProviderError, VOICE_MAX_BYTES, VOICE_MODELS, transcribeAudio, type ProviderId } from './providers';
import { dayOf } from './memory';

export const MAX_SECONDS = 20 * 60;

/** By file name, because browsers often give WhatsApp's .opus files no type at all. .opus is Ogg Opus. */
const BY_EXT: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm' };
export const ACCEPT = '.mp3,.m4a,.ogg,.oga,.opus,.wav,.webm,audio/*';

export type AudioCheck = { ok: true; mime: string; uploadName: string } | { ok: false; message: string };

export const canTranscribe = (p: ProviderId) => !!VOICE_MODELS[p].solo;

/** `seconds` is null when the browser can't read the length (Safari can't play Ogg Opus); the size limit still applies. */
export function checkAudio(file: { name: string; type: string; size: number }, provider: ProviderId, seconds: number | null): AudioCheck {
  if (!canTranscribe(provider)) return { ok: false, message: `${PROVIDERS[provider].name} can't turn audio into text. Voice notes need an OpenAI or Google key for now. You can type it instead.` };
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
  const mime = BY_EXT[ext] ?? (file.type.startsWith('audio/') ? file.type.split(';')[0] : '');
  if (!mime) return { ok: false, message: 'Void can take mp3, m4a, ogg or opus (WhatsApp), and wav audio. This file is not one of those.' };
  if (seconds !== null && seconds > MAX_SECONDS) return { ok: false, message: 'This is longer than 20 minutes. Void takes voice notes up to 20 minutes each.' };
  if (file.size > VOICE_MAX_BYTES[provider]) return { ok: false, message: `This file is too big for ${PROVIDERS[provider].name} (over ${Math.round(VOICE_MAX_BYTES[provider] / 1024 / 1024)} MB).` };
  // OpenAI picks the format from the name and has no .opus in its list, so send it as .ogg (same bytes).
  const base = file.name.replace(/\.[^.]*$/, '') || 'voice-note';
  const uploadExt = ext === 'opus' || ext === 'oga' ? 'ogg' : (ext || Object.entries(BY_EXT).find(([, m]) => m === mime)?.[0] || 'ogg');
  return { ok: true, mime, uploadName: `${base}.${uploadExt}` };
}

export interface Draft { source: 'voice' | 'file'; group: boolean; turns: VoiceTurn[]; unclear: string[] }

/** One AI call. The draft lives only on screen until `confirmVoice`. */
export async function transcribe(creds: Creds, audio: Blob, opts: { mime: string; uploadName: string; group: boolean; source: 'voice' | 'file' }): Promise<Draft> {
  const raw = await transcribeAudio(creds.provider, creds.apiKey, audio, opts, creds.fetchImpl ?? fetch);
  const turns = raw.turns.map((t) => ({ speaker: t.speaker, text: t.text.trim() })).filter((t) => t.text);
  if (!turns.length) throw new ProviderError("Void couldn't hear any words in this. Try again, or type it instead.");
  // Solo note: it is all the user's own words, as one turn. Group: nothing is assumed to be theirs until they tick it.
  const out: VoiceTurn[] = opts.group ? turns.map((t) => ({ ...t, own: false })) : [{ speaker: turns.length === 1 ? turns[0].speaker : '', text: turns.map((t) => t.text).join('\n\n'), own: true }];
  return { source: opts.source, group: opts.group, turns: out, unclear: raw.unclear };
}

const rid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/**
 * The user's yes. Saves the note and one message made of their own words only.
 * Void does not reply to a voice note (C19), except in a heavy moment: the same on-device word list as typed text
 * (F6) runs on the user's own words, and on a hit Void adds its fixed step-back line, so Talk offers their people.
 * It needs no AI key, so it works offline.
 */
export async function confirmVoice(vault: Vault, draft: Draft, opts: { topic: string; keepOthers: boolean; now?: Date }): Promise<{ mine: Message; reply: Message | null }> {
  const own = draft.turns.filter((t) => t.own && t.text.trim());
  if (!own.length) throw new Error('No own words ticked');
  const now = opts.now ?? new Date();
  const note: VoiceNote = { id: `v-${rid()}`, createdAt: now.toISOString(), source: draft.source, group: draft.group,
    turns: draft.turns.filter((t) => t.text.trim() && (t.own || opts.keepOthers)) };
  const text = own.map((t) => t.text.trim()).join('\n\n');
  const heavy = localHeavy(text);
  const mine: Message = { id: rid(), day: dayOf(now), topic: opts.topic, createdAt: now.toISOString(), role: 'user',
    text, source: draft.source, voiceNote: note.id, ...(heavy ? { flags: { ...NO_FLAGS, heavy: true } } : {}) };
  const reply: Message | null = heavy
    ? { id: rid(), day: dayOf(now), topic: opts.topic, createdAt: new Date(now.getTime() + 1).toISOString(), role: 'void', text: HEAVY_LINE, source: draft.source, flags: { ...NO_FLAGS, heavy: true } }
    : null;
  await vault.put('voiceNotes', note.id, note);
  await vault.put('messages', mine.id, mine);
  if (reply) await vault.put('messages', reply.id, reply);
  return { mine, reply };
}

/** Splits text so the unsure words can be marked. Whole-word, case-insensitive. */
export function highlight(text: string, unclear: string[]): { text: string; unclear: boolean }[] {
  const words = unclear.map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!words.length) return [{ text, unclear: false }];
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${esc.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  const out: { text: string; unclear: boolean }[] = []; let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > at) out.push({ text: text.slice(at, m.index), unclear: false });
    out.push({ text: m[0], unclear: true }); at = m.index! + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), unclear: false });
  return out.length ? out : [{ text, unclear: false }];
}
