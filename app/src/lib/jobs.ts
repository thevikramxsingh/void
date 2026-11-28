// The job runner: every AI task goes through here. One call, validate the JSON, retry once, then fail in plain words.
import { completeJson, ProviderError, type ProviderId, type Turn } from './providers';

export interface Creds { provider: ProviderId; apiKey: string; fetchImpl?: typeof fetch }
export class JobFailed extends Error { constructor(msg = "Void couldn't do that right now. Try again in a moment.") { super(msg); } }

function parse(raw: string): unknown {
  const t = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(t); } catch { return undefined; }
}

/** `validate` returns the clean value, or null if the output is not acceptable. Provider errors pass through (they are already plain words). */
export async function runJson<T>(creds: Creds, system: string, turns: Turn[], validate: (x: unknown) => T | null): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await completeJson(creds.provider, creds.apiKey, attempt === 0 ? system : system + '\nYour last answer was not valid. Answer again with only the JSON object, following every rule.', turns, creds.fetchImpl ?? fetch);
    const v = validate(parse(raw));
    if (v !== null) return v;
  }
  throw new JobFailed();
}

/** Code check shared by every job: Void never names a disorder or diagnoses. */
const DIAGNOSIS = /\b(depress(ed|ion|ive)|bipolar|ptsd|adhd|ocd|schizo\w*|borderline|anxiety disorder|panic disorder|diagnos\w*)\b/i;
export const hasDiagnosis = (text: string): boolean => DIAGNOSIS.test(text);

/** Code check shared by every job that quotes the user (cards, threads): finds the quote in the text, ignoring case,
 *  spacing and punctuation, and returns the text's own exact words, or null if the words are not there. */
export function findQuote(text: string, quote: string): string | null {
  const words = quote.split(/[^\p{L}\p{N}'’]+/u).filter(Boolean);
  if (!words.length) return null;
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]"));
  const m = text.match(new RegExp(`(?<![\\p{L}\\p{N}])${esc.join("[^\\p{L}\\p{N}'’]+")}(?![\\p{L}\\p{N}])`, 'iu'));
  return m ? m[0] : null;
}

export { ProviderError };
