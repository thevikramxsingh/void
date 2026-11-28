import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { DEMO } from './demo';

describe('demo mode (F3)', () => {
  it('demo data never touches real storage', () => {
    const src = readFileSync(new URL('./demo.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/indexedDB|localStorage|vault/i);
  });
  it('has something to look at on every main screen', () => {
    expect(DEMO.chat.length).toBeGreaterThan(0);
    expect(DEMO.cards.length).toBeGreaterThan(0);
    expect(DEMO.threads.length).toBeGreaterThan(0);
    expect(DEMO.chapters.length).toBeGreaterThan(0);
    expect(DEMO.brief.length).toBeGreaterThan(0);
  });
});
