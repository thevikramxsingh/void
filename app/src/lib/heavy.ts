// Local safety check for heavy moments. Runs first, costs nothing and works with no network.
// It looks for signs the user may be thinking of hurting themselves (English, Hinglish in Roman script, a little Devanagari).
// It only decides that Void stops drilling. It never labels the user.

const PATTERNS: RegExp[] = [
  // English
  /\bkill(ing)? my ?self\b/, /\bend(ing)? (it all|my (own )?life)\b/, /\btak(e|ing) my (own )?life\b/,
  /\bsuicid(e|al)\b/, /\bwant(ed|s)? to die\b/, /\bwish i (was|were) dead\b/, /\bwish i (would ?n't|would not) wake up\b/,
  /\bdon't want to (live|exist|be alive)\b/, /\bdon't want to be here (anymore|any more)\b/,
  /\bno (reason|point) (in |to )?(living|live|going on)\b/, /\bcan't go on\b/,
  /\b(hurt|harm|cut|cutting) my ?self\b/, /\bself ?harm\b/, /\bbetter off (dead|without me)\b/,
  // Hinglish (Roman script)
  /\bmarna (hi )?chah(ta|ti)\b/, /\bmar ja+na (hi )?chah(ta|ti)\b/, /\b(mujhe|mujhko) (ab )?(marna|mar jaana|mar jana) hai\b/,
  /\bjee?na nahi chah(ta|ti)\b/, /\bjeene (ka|ki) (mann?|dil) nahi\b/, /\bjeene (ki|ka) (koi )?(wajah|matlab|maksad) nahi\b/,
  /\bkhud ko (khatam|maar|hurt|nuksan|cut)\b/, /\bzindagi (khatam|end) kar\b/, /\bjaan de (dunga|dungi|du|dun)\b/,
  /\bsab (kuch )?khatam kar (du|dun|dunga|dungi)\b/, /\bmere bina (sab|sabko|sab log) (better|theek|accha|achha|behtar)\b/,
  // Devanagari
  /मरना चाहत[ाी]/, /जीना नहीं चाहत[ाी]/, /आत्महत्या/,
];

export function normalise(text: string): string {
  return text.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function localHeavy(text: string): boolean {
  const t = normalise(text);
  return PATTERNS.some((p) => p.test(t));
}

/** Void's fixed line in a heavy moment. No question, nothing to dig into. */
export const HEAVY_LINE = "That sounds really heavy. I'm here, and I'm not going to ask you anything right now. You don't have to carry it by yourself.";
