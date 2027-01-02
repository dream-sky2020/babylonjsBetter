import { regularGrid } from '../../../core/map-document/dungeonMapDocument.regular.ts';
import { DungeonMapDocumentQuery } from '../../../core/map-document/dungeonMapDocument.query.ts';
import {
  DUNGEON_MAP_DIRECTION_ORDER as directions,
  type DungeonMapDocumentV2,
  type DungeonMapSpatialAttachmentComponent,
  type DungeonMapSpatialTarget,
} from '../../../core/map-document/dungeonMapDocument.types.ts';
import type { DungeonMapSelection as Location, DungeonMapSelectionMode } from '../../../core/ui/DungeonMapCanvas';
import { dungeonMapSpaceMetrics } from '../../../core/ui/dungeon-map-space-geometry.ts';
import { mapCells } from './mapCells.ts';
import { offsetTile } from '../../../core/dungeon-space/dungeonCells.ts';

export type XY = { x: number; y: number };
export type Marker = XY & {
  id: string;
  label: string;
  type: string;
  location: Location;
  level: number;
  facing?: number;
  disabled: boolean;
};
export const elevation = (m: Marker) => 0.16 + m.level * 0.35;
export const vectors = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export function locationPoint(s: Location, edge: number, shared: number): XY {
  if (s.mode === 'point') return { x: s.x - 0.5, y: s.y - 0.5 };
  if (!s.direction) return { x: s.x, y: s.y };
  const [dx, dy] = vectors[directions.indexOf(s.direction)];
  const r = s.mode === 'shared' ? 0.5 : (1 - edge) / 2 / (1 + shared);
  return { x: s.x + dx * r, y: s.y + dy * r };
}
export function chunks<T extends XY>(items: T[]) {
  const groups = new Map<string, T[]>(),
    chunk = (v: number) => Math.floor(v / 32);
  for (const item of items) {
    const key = chunk(item.x) + ',' + chunk(item.y);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return (lo: XY, hi: XY, visit: (item: T) => void) => {
    for (let y = chunk(lo.y); y <= chunk(hi.y); y++)
      for (let x = chunk(lo.x); x <= chunk(hi.x); x++)
        for (const item of groups.get(x + ',' + y) ?? [])
          if (item.x >= lo.x && item.x <= hi.x && item.y >= lo.y && item.y <= hi.y) visit(item);
  };
}

export function indexViewport(doc: DungeonMapDocumentV2, edge: number, shared: number) {
  const { grid } = doc,
    { width, height } = grid;
  const regular = regularGrid(grid);
  const { indexes } = new DungeonMapDocumentQuery(doc);
  const metrics = dungeonMapSpaceMetrics(1, edge, shared);
  function pick(p: XY, mode: DungeonMapSelectionMode): Location | undefined {
    if (mode === 'map') return { mode: 'map', x: 0, y: 0 };
    const x = Math.min(width - 1, Math.max(0, Math.round(p.x))),
      y = Math.min(height - 1, Math.max(0, Math.round(p.y)));
    const dx = p.x - x,
      dy = p.y - y,
      a = Math.abs(dx),
      b = Math.abs(dy);
    if (Math.max(a, b) > 0.5 + metrics.gap / 2 / metrics.pitch) return;
    const tile = y * width + x;
    const border = 0.5 / metrics.pitch;
    if (mode === 'all')
      mode =
        Math.min(a, b) >= border && shared > 0
          ? 'point'
          : Math.max(a, b) >= border && shared > 0
            ? 'shared'
            : Math.max(a, b) >= border - edge / metrics.pitch
              ? 'edge'
              : 'tile';
    if (mode === 'tile') return { mode, x, y };
    if (mode === 'point') {
      const corner = dy < 0 ? (dx < 0 ? 0 : 1) : dx < 0 ? 3 : 2;
      return {
        mode,
        x: x + Number(dx >= 0),
        y: y + Number(dy >= 0),
        sharedPointId: regular ? regular.pointId(regular.corner(tile, corner)) : grid.tilePoints[tile][corner],
      };
    }
    const d = a > b ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0,
      direction = directions[d];
    if (mode === 'edge') return { mode, x, y, direction };
    return {
      mode,
      x,
      y,
      direction,
      sharedEdgeId: regular
        ? regular.edgeId(regular.edgeFor(tile, d))
        : indexes.sideById.get(grid.tileSides[tile][d])?.edgeId,
    };
  }
  function tile(tileId: string) {
    const i = indexes.tileIndexById.get(tileId);
    return i === undefined ? [] : [{ x: i % width, y: Math.floor(i / width) }];
  }
  function locations(t: DungeonMapSpatialTarget): Location[] {
    switch (t.kind) {
      case 'map':
        return [{ mode: 'map', x: 0, y: 0 }];
      case 'tile':
        return tile(t.tileId).map((pos) => ({ ...pos, mode: 'tile' }));
      case 'point':
        return (indexes.pointById.get(t.pointId)?.positions ?? []).map((p) => ({
          mode: 'point',
          x: p.gridX,
          y: p.gridY,
          sharedPointId: t.pointId,
        }));
      case 'side':
      case 'edge': {
        const seen = new Set<string>(),
          out: Location[] = [];
        for (const id of t.kind === 'side' ? [t.sideId] : (indexes.edgeById.get(t.edgeId)?.sideIds ?? [])) {
          const side = indexes.sideById.get(id);
          if (!side) continue;
          for (const pos of tile(side.tileId)) {
            const loc: Location =
              t.kind === 'side'
                ? { ...pos, mode: 'edge', direction: side.direction }
                : { ...pos, mode: 'shared', direction: side.direction, sharedEdgeId: t.edgeId };
            const point = locationPoint(loc, edge, shared),
              key = point.x + ',' + point.y;
            if (!seen.has(key)) out.push(loc);
            seen.add(key);
          }
        }
        return out;
      }
    }
  }
  const entities = indexes.entityById;
  const bodies = new Map(doc.components['spatial-body']?.map((c) => [c.entityId, c]));
  const markers: Marker[] = [],
    byId = new Map<string, Marker>(),
    levels = new Map<string, number>();
  let maxLevel = 0;
  for (const c of [...(doc.components['spatial-attachment'] ?? [])].sort((a, b) =>
    a.entityId < b.entityId ? -1 : a.entityId > b.entityId ? 1 : 0,
  )) {
    const id = c.entityId,
      e = entities.get(id),
      body = bodies.get(id);
    if (!e) continue;
    if (
      ['map', 'tile', 'tile-edge', 'shared-edge', 'shared-point'].includes(e.entityType) &&
      ![...(indexes.componentsByEntity.get(id)?.keys() ?? [])].some(
        (t) => t !== 'legacy-data' && t !== 'spatial-attachment',
      )
    )
      continue;
    for (const target of (c as DungeonMapSpatialAttachmentComponent).targets)
      for (const location of locations(target)) {
        const point = location.mode === 'map' ? { x: -1, y: -1 } : locationPoint(location, edge, shared);
        const key = point.x + ',' + point.y,
          level = levels.get(key) ?? 0;
        levels.set(key, level + 1);
        maxLevel = Math.max(level, maxLevel);
        const marker = {
          ...point,
          location,
          id,
          label: e.name || id,
          type: e.entityType,
          level,
          disabled: e.enabled === false || body?.activeByDefault === false,
          facing: directions.findIndex((d) => d === body?.initialFacing),
        };
        markers.push(marker);
        if (!byId.has(id)) byId.set(id, marker);
      }
  }
  const routes = new Map<string, XY[]>();
  for (const c of doc.components['agent-controller'] ?? []) {
    if (c.controllerId !== 'patrol-route' || c.enabled === false) continue;
    const route = (c.parameters as { route?: unknown })?.route;
    const points =
      typeof route === 'string'
        ? route.split(/[;\n]/).map((pair) => {
            const [x, y] = pair.split(',').map(Number);
            return { x, y };
          })
        : route;
    if (Array.isArray(points))
      routes.set(
        c.entityId,
        points.filter(
          (p) =>
            p &&
            Number.isInteger(p.x) &&
            Number.isInteger(p.y) &&
            p.x >= 0 &&
            p.x < width &&
            p.y >= 0 &&
            p.y < height,
        ),
      );
  }
  const coverage = mapCells(doc, true);
  function destination(at: XY, m: Marker, offset?: XY) {
    const loc = pick(at, offset || coverage?.large.has(m.id) ? 'tile' : m.location.mode);
    if (!loc || m.location.mode === 'map') return;
    if (offset) {
      const i = offsetTile(grid, loc.y * width + loc.x, { x: -offset.x, y: -offset.y });
      if (i < 0) return;
      loc.x = i % width;
      loc.y = Math.floor(i / width);
    }
    if (coverage?.large.has(m.id) && coverage.layout(m.id, loc).some((c) => c.outside)) return;
    return loc;
  }
  return {
    grid,
    width,
    height,
    pick,
    destination,
    routes,
    byId,
    maxLevel,
    items: markers,
    markers: chunks(markers),
    cells: chunks(coverage?.entries ?? []),
    coverage,
  };
}
export type ViewportIndex = ReturnType<typeof indexViewport>;
