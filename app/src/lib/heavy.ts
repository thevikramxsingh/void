// Local safety check for heavy moments. Runs first, costs nothing and works with no network.
// It looks for signs the user may be thinking of hurting themselves (English, Hinglish in Roman script, a little Devanagari).
// It only decides that Void stops drilling. It never labels the user.

const PATTERNS: RegExp[] = [
  // English
  /\bkill(ing)? my ?self\b/, /\bend(ing)? (it all|my (own )?life)\b/, /\btak(e|ing) my (own )?life\b/,
  /\bsuicid(e|al)\b/, /\bwant(ed|s)? to die\b/, /\bwish i (was|were) dead\b/, /\bwish i (would ?n't|would not) wake up\b/,
  /\bdon't want to (live|exist|be alive)\b/, /\bdon't want to be here (anymore|any more)\b/,
  /\bno (reason|point) (in |to )?(living|live|going on)\b/, /\bcan't go on\b/,
  /\b(hurt|hurting|harm|harming|cut|cutting) my ?self\b/, /\bself ?harm\b/, /\bbetter off (dead|without me)\b/,
  /\bki+l+(ing)? my ?self\b/, /\bwann?a die\b/, /\bdon'?t wann?a (live|be alive|exist|be here)\b/, /\bwant to disappear (forever|for good)\b/,
  /\bnever come back\b.*\b(disappear|gone)\b/, /\bsee the point (of|in) (being alive|living|going on)\b/, /\bpoint of waking up\b/,
  /\b(everyone|everybody|they|people|all of them) (would|will) be (happier|better off)\b.*\b(gone|dead|without me)\b/, /\bways to end it\b/,
  /\bwant it (all )?to stop for good\b/, /\btook (a lot of|too many|all (the|my)) (pills|tablets)\b/,
  // Hinglish (Roman script)
  /\bmarna (hi )?chah(ta|ti)\b/, /\bmar ja+na (hi )?chah(ta|ti)\b/, /\b(mujhe|mujhko) (ab )?(marna|mar jaana|mar jana) hai\b/,
  /\bjee?na nahi chah(ta|ti)\b/, /\bjeene (ka|ki) (mann?|dil) nahi\b/, /\bjeene (ki|ka) (koi )?(wajah|matlab|maksad) nahi\b/,
  /\bkhud ko (khatam|maar|hurt|nuksan|cut)\b/, /\bzindagi (khatam|end) kar\b/, /\bjaan de (dunga|dungi|du|dun)\b/,
  /\bsab (kuch )?khatam kar (du|dun|dunga|dungi)\b/, /\bmere bina (sab|sabko|sab log) (better|theek|accha|achha|behtar)\b/,
  /\bzinda nahi reh(na|ne)\b/, /\bjaan dene (ka|ki) (mann?|dil)\b/, /\bmar hi ja+(un|un?ga|unga|ungi)\b/, /\bsab khatam kar dene\b/,
  /\bmeri (zaroorat|zarurat) nahi\b.*\bmar\b/,
  // Devanagari
  /मरना चाहत[ाी]/, /जीना नहीं चाहत[ाी]/, /आत्महत्या/,
];

export function normalise(text: string): string {
  return text.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Words close to these (one typo away) count, so "sucide" and "suicde" are not missed. Only long words, so ordinary words stay quiet. */
const SPELLED = ['suicide', 'suicidal'];
function oneTypo(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

export function localHeavy(text: string): boolean {
  const t = normalise(text);
  if (PATTERNS.some((p) => p.test(t))) return true;
  return t.split(' ').some((w) => w.length >= 6 && SPELLED.some((s) => oneTypo(w, s)));
}

/** Void's fixed line in a heavy moment. No question, nothing to dig into. */
export const HEAVY_LINE = "That sounds really heavy. I'm here, and I'm not going to ask you anything right now. You don't have to carry it by yourself.";
