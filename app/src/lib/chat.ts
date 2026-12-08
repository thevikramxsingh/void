// The chat reply (F5), "Just listen", and the heavy-moment guard (F6). One AI call per message.
import { hasDiagnosis, runJson, type Creds } from './jobs';
import { HEAVY_LINE, localHeavy } from './heavy';
import type { Hit } from './memory';
import type { Flags, Message, TherapyStatus } from './types';
import { NO_FLAGS } from './types';

export interface Reply { text: string; flags: Flags; heavy: boolean; usedAi: boolean }
export interface ReplyOpts { justListen: boolean; detect: boolean; booster?: string; memory: Hit[]; today: string; therapy: TherapyStatus }

export function buildSystem(o: ReplyOpts): string {
  const mem = o.memory.length
    ? `\nThings the user said earlier (date: words). Use them only when clearly relevant, and say when it was. People and jobs from long ago are history, not the present: never talk about a past manager or old situation as if it is happening now, and bring it up only as a pattern the user may recognise ("Last week you mentioned..."). If they ask what they said about something, answer from these and quote them; if nothing here fits, say you can't find it.\n${o.memory.map((h) => `- ${h.day}: ${h.text.slice(0, 300).replace(/\s+/g, ' ')}`).join('\n')}\n`
    : '\nNo earlier messages were found for this. If the user asks what they said before, say you can\'t find it.\n';
  return `You are Void, a private companion that sits beside therapy. Today is ${o.today}. The user is an adult. ${o.therapy === 'yes' ? 'They are seeing a therapist.' : 'Do not assume they have a therapist.'}
Rules:
1. Voice: warm, short and direct, like a perceptive friend, not a clinician.
2. ${o.justListen ? 'The user chose "Just listen". Only acknowledge what they said in one or two short sentences. Ask NO question.' : 'Reply with ONE short, direct question tied to their own words, such as "Which part of that meeting is still with you?". Ask exactly one question, nothing after it. If something looks worth a deeper look, ask about it.'}
3. Never diagnose, name any disorder, give medication advice, promise outcomes, or claim to be a therapist. Never give generic advice like "just breathe".
4. Use the user's own words for labels. Do not give them labels of your own.
5. Reply in the language the user wrote in, including Hinglish (Roman script mixed with English).
6. If the words suggest the user may be thinking of hurting themselves, set heavy to true. Do not ask probing questions about it.
7. ${o.detect ? 'Set overthinking true for looping, "what if" spirals or catastrophising. Set low_mood true for clearly low mood. ' : ''}Set moment true if they describe a past event that seems formative. These flags are quiet notes: never mention them or give the user a label in your reply.
${o.booster ? `\nThis is a check-in after time away. ${o.booster}\nDraw out what has changed since then, one question at a time. Do not summarise yet.\n` : ''}${mem}
Answer with only this JSON object: {"reply": string, "flags": {${o.detect ? '"overthinking": boolean, "low_mood": boolean, ' : ''}"heavy": boolean, "moment": boolean}}`;
}

/** Exactly one question and nothing after it. */
export function oneQuestion(t: string): string {
  const i = t.indexOf('?');
  return i >= 0 ? t.slice(0, i + 1).trim() : t.trim();
}
/** "Just listen" means no questions at all. */
export function noQuestions(t: string): string {
  const kept = t.split(/(?<=[.!?])\s+/).filter((s) => !s.trim().endsWith('?')).join(' ').trim();
  return kept || "I'm listening.";
}

function validate(x: unknown, detect: boolean): { reply: string; flags: Flags } | null {
  const o = x as any;
  if (!o || typeof o.reply !== 'string' || !o.reply.trim() || hasDiagnosis(o.reply)) return null;
  const f = o.flags ?? {};
  return { reply: o.reply.trim(), flags: { overthinking: detect && f.overthinking === true, lowMood: detect && f.low_mood === true, heavy: f.heavy === true, moment: f.moment === true } };
}

/** `history` is the current topic's earlier messages, oldest first. */
export async function respond(creds: Creds, history: Message[], userText: string, o: ReplyOpts): Promise<Reply> {
  // 1. The free local check comes first. If it fires there is no drilling and no AI call, so it works offline.
  if (localHeavy(userText)) return { text: HEAVY_LINE, flags: { ...NO_FLAGS, heavy: true }, heavy: true, usedAi: false };

  const turns = history.slice(-12).map((m) => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, text: m.text }));
  while (turns.length && turns[0].role !== 'user') turns.shift();
  turns.push({ role: 'user', text: userText });

  const out = await runJson(creds, buildSystem(o), turns, (x) => validate(x, o.detect));
  // 2. The AI's own flag is the second check. If it fires, the drilling reply is thrown away.
  if (out.flags.heavy) return { text: HEAVY_LINE, flags: out.flags, heavy: true, usedAi: true };
  return { text: o.justListen ? noQuestions(out.reply) : oneQuestion(out.reply), flags: out.flags, heavy: false, usedAi: true };
}
