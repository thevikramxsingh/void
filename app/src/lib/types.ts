import type { ProviderId } from './providers';

export type TherapyStatus = 'yes' | 'not-now' | 'never';
export interface Profile { adultConfirmed: true; therapy: TherapyStatus; createdAt: string }
export interface Settings {
  provider: ProviderId;
  apiKey: string;           // lives only inside the encrypted store
  lockMinutes: number;      // 5 to 60
  lastBackupAt?: string;
  backupReminder: boolean;
}
export const DEFAULT_LOCK_MINUTES = 10;
