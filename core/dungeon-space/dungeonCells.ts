import type { OpenCorners } from './dungeonCorners.ts';

export type CellOffset = { x: number; y: number };
export type CellGrid = { width: number; height: number; topologyMode?: string };
export const ORIGIN: readonly CellOffset[] = [{ x: 0, y: 0 }];

export function validCells(value: unknown): value is CellOffset[] {
  if (!Array.isArray(value) || !value.length) return false;
  const seen = new Set<string>();
  for (const p of value) {
    if (!Number.isSafeInteger(p?.x) || !Number.isSafeInteger(p?.y)) return false;
    const key = p.x + ',' + p.y;
    if (seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

export function offsetTile(grid: CellGrid, anchor: number, offset: CellOffset) {
  const { width, height, topologyMode: mode } = grid;
  if (!Number.isInteger(anchor) || anchor < 0 || anchor >= width * height) return -1;
  let x = (anchor % width) + offset.x,
    y = Math.floor(anchor / width) + offset.y;
  if (mode === 'loop' || mode === 'loop-horizontal') x = ((x % width) + width) % width;
  if (mode === 'loop' || mode === 'loop-vertical') y = ((y % height) + height) % height;
  return x < 0 || y < 0 || x >= width || y >= height ? -1 : y * width + x;
}

export function exteriorCorners(
  grid: CellGrid,
  tile: number,
  solid: ReadonlySet<number>,
  open: OpenCorners,
): OpenCorners {
  if (solid.size <= 1) return open;
  const neighbor = (x: number, y: number) => {
    const other = offsetTile(grid, tile, { x, y });
    return other !== tile && solid.has(other);
  };
  const n = !neighbor(0, -1),
    s = !neighbor(0, 1),
    w = !neighbor(-1, 0),
    e = !neighbor(1, 0);
  return {
    northWest: n && w && open.northWest,
    northEast: n && e && open.northEast,
    southWest: s && w && open.southWest,
    southEast: s && e && open.southEast,
  };
}
