import { dungeonMinimapTileClips } from '../../../core/dungeon-minimap/dungeonMinimap.ts';

export const MINIMAP_EXAMPLE_SIZE = 3;
const center = 4;
const adjacent = [
  { index: 0, label: '左上' }, { index: 1, label: '上' }, { index: 2, label: '右上' },
  { index: 3, label: '左' }, { index: 5, label: '右' },
  { index: 6, label: '左下' }, { index: 7, label: '下' }, { index: 8, label: '右下' },
];

export function buildMinimapTileExamples() {
  const distinct = new Map<string, {
    blockedTiles: number[];
    cardinalLabels: string[];
    neighborLabels: string[];
    clips: ReturnType<typeof dungeonMinimapTileClips>;
  }>();

  for (let mask = 0; mask < (1 << adjacent.length); mask += 1) {
    const neighbors = adjacent.filter((_neighbor, bit) => (mask & (1 << bit)) !== 0);
    const blockedTiles = [center, ...neighbors.map(neighbor => neighbor.index)];
    const clips = dungeonMinimapTileClips(1, 1, MINIMAP_EXAMPLE_SIZE, MINIMAP_EXAMPLE_SIZE, new Set(blockedTiles));
    const signature = JSON.stringify(clips);
    if (distinct.has(signature)) continue;
    distinct.set(signature, {
      blockedTiles,
      cardinalLabels: neighbors.filter(neighbor => neighbor.index % 2 === 1).map(neighbor => neighbor.label),
      neighborLabels: neighbors.map(neighbor => neighbor.label),
      clips,
    });
  }

  return [...distinct.values()];
}
