import { solidTiles } from '../dungeon-spatial/spatialCells.ts';
import type { SpatialState } from '../dungeon-spatial/dungeonSpatialState.ts';

export type DungeonMinimapModel = {
  width: number;
  height: number;
  blockedTiles: number[];
};

export function flipDungeonMinimap(
  model: DungeonMinimapModel, { horizontal, vertical }: { horizontal: boolean; vertical: boolean },
): DungeonMinimapModel {
  if (!horizontal && !vertical) return model;
  const { width, height } = model;
  const blockedTiles = model.blockedTiles.map(index => {
    const x = index % width;
    const y = Math.floor(index / width);
    const column = horizontal ? width - 1 - x : x;
    const row = vertical ? height - 1 - y : y;
    return row * width + column;
  });
  return { ...model, blockedTiles: blockedTiles.sort((a, b) => a - b) };
}

export function projectDungeonMinimap(
  grid: Pick<DungeonMinimapModel, 'width' | 'height'>,
  spatial: Pick<SpatialState, 'bodies' | 'colliders'>,
): DungeonMinimapModel {
  const { width, height } = grid;
  const blocked = new Set<number>();
  for (const body of spatial.bodies.values()) {
    const { tileIndex } = body;
    if (!body.enabled || body.mobility !== 'fixed') continue;
    if (!Number.isInteger(tileIndex) || tileIndex < 0 || tileIndex >= width * height) continue;
    if (body.coverage) {
      for (const tile of solidTiles(body.coverage)) blocked.add(tile);
      continue;
    }
    if (body.colliderIds.some(id => {
      const collider = spatial.colliders.get(id);
      return collider?.response === 'block' && collider.enabled !== false;
    })) blocked.add(tileIndex);
  }
  return { width, height, blockedTiles: [...blocked].sort((a, b) => a - b) };
}

export const DUNGEON_MINIMAP_TILE_SIZE = 16;
export const DUNGEON_MINIMAP_ATLAS_PATH = 'autotile_transparent.png';
export const DUNGEON_MINIMAP_ATLAS_EXTENTS = { width: 104, height: 64 };
export const DUNGEON_MINIMAP_SCALE_PERCENT = { min: 50, max: 175, normal: 100 };

type AtlasClip = {
  sx: number;
  sy: number;
  width: number;
  height: number;
  x: number;
  y: number;
};

// The south-facing wall has a different profile from the north edge. The atlas
// has separate sprites for each, plus four cuts for the concave joins.
const innerNorthWest = { sx: 96, sy: 32, width: 8, height: 2, x: 0, y: 0 };
const innerNorthEast = { sx: 88, sy: 32, width: 8, height: 2, x: 8, y: 0 };
const innerSouthWest = { sx: 96, sy: 21, width: 8, height: 11, x: 0, y: 5 };
const innerSouthEast = { sx: 88, sy: 21, width: 8, height: 11, x: 8, y: 5 };

export function dungeonMinimapTileClips(
  x: number, y: number, width: number, height: number, blocked: ReadonlySet<number>,
): AtlasClip[] {
  const contains = (column: number, row: number) =>
    column >= 0 && column < width && row >= 0 && row < height && blocked.has(row * width + column);
  const north = contains(x, y - 1), south = contains(x, y + 1);
  const west = contains(x - 1, y), east = contains(x + 1, y);
  const column = west ? (east ? 1 : 2) : (east ? 0 : 3);
  const row = north ? (south ? 1 : 2) : (south ? 0 : 3);
  const tile = DUNGEON_MINIMAP_TILE_SIZE;
  const clips: AtlasClip[] = [];
  if (column !== 1 || row !== 1) {
    clips.push({ sx: column * tile, sy: row * tile, width: tile, height: tile, x: 0, y: 0 });
  }
  if (north && west && !contains(x - 1, y - 1)) clips.push(innerNorthWest);
  if (north && east && !contains(x + 1, y - 1)) clips.push(innerNorthEast);
  if (south && west && !contains(x - 1, y + 1)) clips.push(innerSouthWest);
  if (south && east && !contains(x + 1, y + 1)) clips.push(innerSouthEast);
  return clips;
}
