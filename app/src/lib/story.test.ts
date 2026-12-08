import { describe, expect, it } from 'vitest';
import type { Chapter, Episode } from './chapters';
import type { Moment } from './moments';
import { layoutStory, readingOrder } from './story';

// Made-up data only.
const ch = (i: number): Chapter => ({ id: `ch${i}`, name: `Chapter ${i}`, description: '', order: i, createdAt: '2026-01-01T00:00:00.000Z' });
const ep = (id: string, chapterId: string, order: number): Episode => ({ id, chapterId, name: `Episode ${id}`, order, cardIds: [] });
const mo = (i: number, episodeId: string, mentions: Moment['mentions'] = []): Moment => ({
  id: `m${i}`, episodeId, title: `Moment ${i}`, what: 'x', felt: '', wish: '', blame: '', emoji: '·', color: '#8794a3', sources: [], mentions, dropped: [], byVoid: false,
  createdAt: `2026-01-01T00:${String(i % 60).padStart(2, '0')}:00.000Z`, updatedAt: '2026-01-01T00:00:00.000Z' });

function big(n: number) {
  const chapters = [0, 1, 2, 3, 4].map(ch), episodes: Episode[] = [], moments: Moment[] = [];
  chapters.forEach((c, i) => [0, 1, 2].forEach((j) => episodes.push(ep(`e${i}${j}`, c.id, j))));
  for (let i = 0; i < n; i++) moments.push(mo(i, episodes[i % episodes.length].id, i % 10 === 0 && i + 1 < n ? [{ kind: 'moment', id: `m${i + 1}` }] : []));
  return { chapters, episodes, moments };
}

describe('story views (F15)', () => {
  it('lays out every chapter, episode and moment with links drawn, and 250 moments are laid out at once with nothing on top of anything', () => {
    const { chapters, episodes, moments } = big(250);
    const t0 = performance.now();
    const g = layoutStory(chapters, episodes, moments);
    expect(performance.now() - t0).toBeLessThan(200);
    expect(g.nodes.filter((n) => n.kind === 'moment')).toHaveLength(250);
    expect(g.nodes.filter((n) => n.kind === 'episode')).toHaveLength(15);
    expect(g.nodes.filter((n) => n.kind === 'chapter')).toHaveLength(5);
    // no two boxes overlap
    const boxes = g.nodes;
    const bad = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => [a.id, b.id]));
    expect(bad).toEqual([]);
    // every episode links to its chapter and every moment to its episode; a moment that mentions another is drawn once
    expect(g.edges.filter((e) => e.kind === 'contains')).toHaveLength(15 + 250);
    expect(g.edges.filter((e) => e.kind === 'link')).toHaveLength(25);
    expect(g.nodes.every((n) => n.x >= 0 && n.y >= 0 && n.x + n.w <= g.width && n.y + n.h <= g.height)).toBe(true);
  });

  it('a link is drawn once when both moments mention each other, and not at all to a moment that is gone', () => {
    const chapters = [ch(0)], episodes = [ep('e', 'ch0', 0)];
    const moments = [mo(1, 'e', [{ kind: 'moment', id: 'm2' }, { kind: 'moment', id: 'gone' }]), mo(2, 'e', [{ kind: 'moment', id: 'm1' }])];
    expect(layoutStory(chapters, episodes, moments).edges.filter((e) => e.kind === 'link')).toHaveLength(1);
  });

  it('reads episodes in the order of the chapters, with their moments in the order they were written', () => {
    const chapters = [ch(1), ch(0)], episodes = [ep('b', 'ch1', 1), ep('a', 'ch1', 0), ep('c', 'ch0', 0)];
    const moments = [mo(2, 'a'), mo(1, 'a'), mo(3, 'b')];
    const r = readingOrder(chapters, episodes, moments);
    expect(r.map((x) => x.episode.id)).toEqual(['c', 'a', 'b']);
    expect(r[1].chapter.name).toBe('Chapter 1');
    expect(r[1].moments.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(r[0].moments).toEqual([]);
  });
});
