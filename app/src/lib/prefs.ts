export function readPref(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
export function writePref(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ignore */ } }
export function applyPrefs() {
  document.documentElement.dataset.theme = readPref('void.theme') === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.large = readPref('void.large') === '1' ? '1' : '0';
}

