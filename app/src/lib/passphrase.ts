export interface Strength { level: 0 | 1 | 2 | 3; label: string }

/** A plain, honest hint. Length matters most, so a few random words beat a short clever one. */
export function passphraseStrength(p: string): Strength {
  if (p.length < 8) return { level: 0, label: p.length === 0 ? '' : 'Too short. Use at least 8 characters.' };
  const words = p.trim().split(/\s+/).length;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (p.length >= 16 || words >= 4) return { level: 3, label: 'Strong' };
  if (p.length >= 12 || kinds >= 3) return { level: 2, label: 'Good' };
  return { level: 1, label: 'Okay. A longer one is safer. Try a few words together.' };
}
