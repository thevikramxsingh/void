import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The page's Content-Security-Policy decides which hosts the browser may call. Every host the app calls must be listed there,
// or that provider silently fails in a real browser even though unit tests (which never apply the policy) pass.
describe('Content-Security-Policy covers every provider host', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1];
  const connect = (/connect-src ([^;]+)/.exec(csp)![1]).split(/\s+/);
  const src = readFileSync(new URL('./providers.ts', import.meta.url), 'utf8');
  const hosts = [...new Set([...src.matchAll(/https?:\/\/[a-z0-9.\-]+(?::\d+)?/gi)].map((m) => m[0]).filter((h) => !/ollama\.com|aistudio|platform\.|console\./.test(h)))];

  it('finds the provider hosts it should check', () => {
    expect(hosts).toEqual(expect.arrayContaining(['https://api.anthropic.com', 'https://api.openai.com', 'https://generativelanguage.googleapis.com', 'http://localhost:11434']));
  });
  it('lists each of them in connect-src', () => { for (const h of hosts) expect(connect, h).toContain(h); });
});
