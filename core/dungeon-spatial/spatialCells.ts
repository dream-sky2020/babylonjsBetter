import {
  exteriorCorners,
  offsetTile,
  ORIGIN,
  type CellGrid,
  type CellOffset,
} from '../dungeon-space/dungeonCells.ts';
import { combinedCorners, type DungeonCorner } from '../dungeon-space/dungeonCorners.ts';
import type { SpatialBody, SpatialCollider, SpatialState } from './dungeonSpatialState.ts';
import { shouldCollidersCollide } from './dungeonCollisionFilter.ts';
import { occupy, release } from './sparseBuckets.ts';

export type CoveredCell = CellOffset & { tile: number; colliders: SpatialCollider[] };
export type Coverage = Map<number, CoveredCell>;
type State = Pick<SpatialState, 'colliders'>;

export function projectCells(grid: CellGrid, state: State, body: SpatialBody, anchor: number): Coverage {
  const cells: Coverage = new Map();
  if (anchor < 0) return cells;
  for (const id of body.colliderIds) {
    const c = state.colliders.get(id);
    if (!c || c.enabled === false) continue;
    for (const p of c.cells ?? ORIGIN) {
      const tile = offsetTile(grid, anchor, p);
      const cell = cells.get(tile);
      if (cell) cell.colliders.push(c);
      else cells.set(tile, { tile, ...p, colliders: [c] });
    }
  }
  // A body without any collider remains addressable for non-blocking events.
  if (!body.colliderIds.length) cells.set(anchor, { tile: anchor, x: 0, y: 0, colliders: [] });
  return cells;
}

export function indexCells(
  grid: CellGrid,
  state: State,
  occupancy: ReadonlyArray<Set<string>>,
  body: SpatialBody,
) {
  const cells = projectCells(grid, state, body, body.tileIndex);
  if (cells.has(-1)) throw Error('占用范围越界 ' + body.id);
  for (const tile of body.coverage?.keys() ?? []) release(occupancy, tile, body.id);
  body.coverage = cells;
  for (const tile of cells.keys()) occupy(occupancy, tile, body.id);
}

export const solidCell = (c: CoveredCell) =>
  c.colliders.some((row) => row.enabled !== false && row.response === 'block');
export const solidTiles = (cells: Coverage) => new Set([...cells.values()].filter(solidCell).map((c) => c.tile));
export function debugCells(grid: CellGrid, cells: Coverage) {
  const solid = solidTiles(cells);
  return [...solid].map((tile) => ({
    tile,
    openCorners: exteriorCorners(grid, tile, solid, combinedCorners(cells.get(tile)!.colliders)),
  }));
}

export function cellConflict(left: CoveredCell, right: CoveredCell) {
  return left.colliders.some((a) => right.colliders.some((b) => shouldCollidersCollide(a, b)));
}

export function blocksCell(
  grid: CellGrid,
  moving: readonly SpatialCollider[],
  other: SpatialBody,
  tile: number,
  corner?: DungeonCorner,
) {
  if (!other.enabled) return false;
  const target = other.coverage?.get(tile);
  if (!target) return false;
  for (const b of target.colliders) {
    if (!moving.some((a) => shouldCollidersCollide(a, b))) continue;
    if (!corner || !exteriorCorners(grid, tile, solidTiles(other.coverage!), b.openCorners)[corner]) return true;
  }
  return false;
}
