import { describe, it, expect } from 'vitest';
import demoSource from './demo.ts?raw';
import { DEMO } from './demo';

describe('demo mode (F3)', () => {
  it('demo data never touches real storage', () => {
    expect(demoSource).not.toMatch(/^\s*import\s/m);
    expect(demoSource).not.toMatch(/indexedDB|localStorage|vault/i);
  });
  it('has something to look at on every main screen', () => {
    expect(DEMO.chat.length).toBeGreaterThan(0);
    expect(DEMO.cards.length).toBeGreaterThan(0);
    expect(DEMO.threads.length).toBeGreaterThan(0);
    expect(DEMO.chapters.length).toBeGreaterThan(0);
    expect(DEMO.brief.length).toBeGreaterThan(0);
  });
});
