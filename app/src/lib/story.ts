// The two story views (F15), as plain code over saved chapters, episodes and moments. No AI.
// layoutStory places every box on one canvas (so the flowchart can zoom and pan). readingOrder lists the episodes to read.
import type { Chapter, Episode } from './chapters';
import type { Moment } from './moments';

export interface StoryNode { id: string; kind: 'chapter' | 'episode' | 'moment'; label: string; x: number; y: number; w: number; h: number; color?: string; emoji?: string }
export interface StoryEdge { from: string; to: string; kind: 'contains' | 'link' }
export interface StoryGraph { nodes: StoryNode[]; edges: StoryEdge[]; width: number; height: number }

const CH_W = 150, EP_W = 150, M_W = 120, M_H = 34, GAP = 10, COLS = 8, COL_GAP = 60, PAD = 20, BLOCK_GAP = 20;

const sorted = <T extends { order: number }>(xs: T[]) => [...xs].sort((a, b) => a.order - b.order);

/** Chapters down the left, then their episodes, then each episode's moments in a grid. One pass, so it stays fast with hundreds of moments. */
export function layoutStory(chapters: Chapter[], episodes: Episode[], moments: Moment[]): StoryGraph {
  const nodes: StoryNode[] = [], edges: StoryEdge[] = [];
  const byEp = new Map<string, Moment[]>();
  for (const m of [...moments].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) (byEp.get(m.episodeId) ?? byEp.set(m.episodeId, []).get(m.episodeId)!).push(m);
  const epX = PAD + CH_W + COL_GAP, mX = epX + EP_W + COL_GAP;
  let y = PAD, width = mX + COLS * (M_W + GAP) - GAP + PAD;
  for (const c of sorted(chapters)) {
    const top = y;
    for (const e of sorted(episodes.filter((x) => x.chapterId === c.id))) {
      const ms = byEp.get(e.id) ?? [];
      const rows = Math.max(1, Math.ceil(ms.length / COLS));
      const h = rows * (M_H + GAP) - GAP;
      nodes.push({ id: e.id, kind: 'episode', label: e.name, x: epX, y: y + h / 2 - M_H / 2, w: EP_W, h: M_H });
      edges.push({ from: c.id, to: e.id, kind: 'contains' });
      ms.forEach((m, i) => {
        nodes.push({ id: m.id, kind: 'moment', label: m.title, x: mX + (i % COLS) * (M_W + GAP), y: y + Math.floor(i / COLS) * (M_H + GAP), w: M_W, h: M_H, color: m.color, emoji: m.emoji });
        edges.push({ from: e.id, to: m.id, kind: 'contains' });
      });
      y += h + BLOCK_GAP;
    }
    const bottom = Math.max(y - BLOCK_GAP, top + M_H);
    nodes.push({ id: c.id, kind: 'chapter', label: c.name, x: PAD, y: (top + bottom) / 2 - M_H / 2, w: CH_W, h: M_H });
    y = Math.max(y, bottom + BLOCK_GAP);
  }
  // A link between two moments is drawn once, however many ways it was found, and only if both still exist.
  const have = new Set(moments.map((m) => m.id)), seen = new Set<string>();
  for (const m of moments) for (const x of m.mentions) {
    if (x.kind !== 'moment' || !have.has(x.id) || x.id === m.id) continue;
    const key = [m.id, x.id].sort().join('|');
    if (!seen.has(key)) { seen.add(key); edges.push({ from: m.id, to: x.id, kind: 'link' }); }
  }
  return { nodes, edges, width, height: Math.max(y, PAD * 2 + M_H) };
}

export interface ReadingEpisode { chapter: Chapter; episode: Episode; moments: Moment[] }

/** Episodes in the order of the chapters, each with its moments oldest first, like the pages of a book. */
export function readingOrder(chapters: Chapter[], episodes: Episode[], moments: Moment[]): ReadingEpisode[] {
  return sorted(chapters).flatMap((chapter) => sorted(episodes.filter((e) => e.chapterId === chapter.id)).map((episode) => ({
    chapter, episode, moments: moments.filter((m) => m.episodeId === episode.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)) })));
}
