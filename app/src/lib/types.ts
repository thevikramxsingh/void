import type { ProviderId } from './providers';

export type TherapyStatus = 'yes' | 'not-now' | 'never';
export interface Profile { adultConfirmed: true; therapy: TherapyStatus; createdAt: string }
export interface Settings {
  provider: ProviderId;
  apiKey: string;           // lives only inside the encrypted store
  lockMinutes: number;      // 5 to 60
  lastBackupAt?: string;
  backupReminder: boolean;
  justListen?: boolean;     // Talk: Void only acknowledges, no questions
  boosterDays?: number;     // a check-in starts after this many days away (F21), 7 to 60, 14 if unset
  pings?: { on?: boolean; startHour?: number; endHour?: number; gapDays?: number };  // F21: browser notifications, off until the user switches them on
  detection?: boolean;      // notice overthinking and low mood to offer gentle help (F16). On unless false.
}
export const DEFAULT_LOCK_MINUTES = 10;

export interface Flags { overthinking: boolean; lowMood: boolean; heavy: boolean; moment: boolean }
export const NO_FLAGS: Flags = { overthinking: false, lowMood: false, heavy: false, moment: false };

/** A chat message. `day` is the user's local date (YYYY-MM-DD). `topic` groups a run of messages. */
export interface Message {
  id: string; day: string; topic: string; createdAt: string;
  role: 'user' | 'void'; text: string; source: 'typed' | 'voice' | 'file';
  flags?: Partial<Flags>;
  voiceNote?: string;       // id in `voiceNotes`, when this message came from a confirmed voice note
}

/** A confirmed voice note. Only `own` turns feed the message (and so cards). Others' turns are here only if the user kept them. The audio itself is not kept. */
export interface VoiceTurn { speaker: string; text: string; own: boolean }
export interface VoiceNote { id: string; createdAt: string; source: 'voice' | 'file'; group: boolean; turns: VoiceTurn[] }

/** Someone the user can reach in a heavy moment. `contact` is a phone or WhatsApp number. */
export interface Person { name: string; contact: string; message: string }
export interface People { safe?: Person; therapist?: Person }
