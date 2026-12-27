import { viewportGrid } from '../map-document/dungeonMapDocument.projection.ts';
import type { DungeonMapCanvasView } from './dungeon-map-canvas-view';

export type Camera = { x: number; y: number; scale: number; fit: boolean };
export type Rect = { left: number; top: number; right: number; bottom: number };
export type Grid = { originX: number; originY: number; pitch: number; cols: number; rows: number };

export function zoomAt(camera: Camera, dx: number, dy: number, scale: number): Camera {
  const shift = 1 / camera.scale - 1 / scale;
  return { x: camera.x + dx * shift, y: camera.y + dy * shift, scale, fit: false };
}

// Include the shared slots on both sides of a cut, including wrap-around endpoints.
export function gridRange(rect: Rect, grid: Grid) {
  const { originX, originY, pitch, cols, rows } = grid;
  return {
    x0: Math.max(0, Math.floor((rect.left - originX) / pitch) - 1),
    y0: Math.max(0, Math.floor((rect.top - originY) / pitch) - 1),
    x1: Math.min(cols, Math.ceil((rect.right - originX) / pitch) + 1),
    y1: Math.min(rows, Math.ceil((rect.bottom - originY) / pitch) + 1),
  };
}

export function spatialIndex(map: DungeonMapCanvasView) {
  type Edge = DungeonMapCanvasView['sharedEdges'][number];
  type Point = DungeonMapCanvasView['sharedPoints'][number];
  const view = viewportGrid(map);
  const r = view?.regular;
  if (r) return ({x0,y0,x1,y1}: ReturnType<typeof gridRange>, attachedOnly=false) => {
    const filter = attachedOnly ? view.attached : undefined;
    if (filter && !filter.points.size && !filter.edges.size) return {edges:[],points:[]};
    const edges = new Set<number>(), points = new Set<number>();
    for (let y=y0; y<=y1; y++) for (let x=x0; x<=x1; x++) {
      if (x<0 || y<0 || x>r.width || y>r.height) continue;
      const p=y*r.pointWidth%r.pointCount + x%r.pointWidth;
      if (!filter || filter.points.has(p)) points.add(p);
      if (x<x1 && y<y1 && x<r.width && y<r.height) {
        for (let d=0; d<4; d++) {
          const e=r.edgeFor(y*r.width+x,d);
          if (!filter || filter.edges.has(e)) edges.add(e);
        }
      }
    }
    return {edges:Array.from(edges,i=>map.sharedEdges[i]), points:Array.from(points,i=>map.sharedPoints[i])};
  };
  const stride = map.width + 1;
  const edges = new Map<number, Edge[]>();
  const points = new Map<number, Point>();
  for (const edge of map.sharedEdges) for (const side of edge.sides) {
    const key = side.y * stride + side.x;
    const bucket = edges.get(key);
    if (bucket) bucket.push(edge);
    else edges.set(key, [edge]);
  }
  for (const point of map.sharedPoints) for (const pos of point.positions) {
    points.set(pos.gridY * stride + pos.gridX, point);
  }
  return ({ x0, y0, x1, y1 }: ReturnType<typeof gridRange>) => {
    const foundEdges = new Set<Edge>();
    const foundPoints = new Set<Point>();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const key = y * stride + x;
      const point = points.get(key);
      if (point) foundPoints.add(point);
      if (x < x1 && y < y1) edges.get(key)?.forEach(edge => foundEdges.add(edge));
    }
    return { edges: [...foundEdges], points: [...foundPoints] };
  };
}

type Chunk = { canvas: HTMLCanvasElement; revision: number; signature: string };
export class ChunkCache {
  private entries = new Map<string, Chunk>();
  private pixels = 0;
  private limit = 16 * 1024 * 1024; // 64 MiB of RGBA pixels

  get(key: string, size: number, revision: number, signature: () => string,
      paint: (ctx: CanvasRenderingContext2D) => void) {
    let entry = this.entries.get(key);
    if (entry) this.entries.delete(key);
    if (!entry || entry.revision !== revision) {
      const next = signature();
      if (!entry) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        this.pixels += size * size;
        entry = { canvas, revision, signature: '' };
      }
      if (entry.signature !== next) paint(entry.canvas.getContext('2d')!);
      entry.signature = next;
      entry.revision = revision;
    }
    this.entries.set(key, entry);
    while (this.pixels > this.limit && this.entries.size > 1) {
      const [id, oldest] = this.entries.entries().next().value!;
      this.entries.delete(id);
      this.pixels -= oldest.canvas.width ** 2;
      // A caller may still use this bitmap during the current frame.
    }
    return entry.canvas;
  }
}
