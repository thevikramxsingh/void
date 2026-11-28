import type { Person } from './types';

/** A WhatsApp link with the message already written. The user presses Send there (browsers can't send for them). */
export function whatsappUrl(p: Person): string | null {
  const digits = p.contact.replace(/[^\d]/g, '');
  if (digits.length < 7) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(p.message)}`;
}
export const DEFAULT_SAFE_MESSAGE = "Hey, got 8 minutes to talk? Nothing serious, just need a chat.";
export const DEFAULT_THERAPIST_MESSAGE = "Hi, I've been having a hard time and would like to talk. Do you have a slot soon?";
