import { traceTileEdgeTrapezoid } from '@/core/ui/dungeon-map-ground';
import { dungeonMapSpaceMetrics } from '@/core/ui/dungeon-map-space-geometry';
import type { Inputs } from './DungeonMapCanvas3D';
import { elevation, locationPoint, vectors, type Marker, type ViewportIndex, type XY } from './mapViewport';
import type { DungeonMapSelection as Location } from '@/core/ui/DungeonMapCanvas';

export type Projection = { project: (p: XY, h?: number) => XY; ground: (p: XY) => XY; size: number };
type Hit = { marker: Marker; offset?: XY };
export type Drop = { marker: Marker; at: Location };
export function createGizmos(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  let spots: { p: XY; r: number; marker: Marker }[] = [];
  let cells = new Map<number, Hit>();
  function draw(input: Inputs, index: ViewportIndex, { project, ground, size }: Projection, drop?: Drop) {
    const w = canvas.width,
      h = canvas.height,
      { width, height } = index;
    const { edgeThicknessRatio: edge, sharedEdgeThicknessRatio: shared, game, selectedEntityId: selected } = input;
    const corners = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: 0, y: h },
      { x: w, y: h },
    ].map(ground);
    const pad = 2 + (game ? 0 : index.maxLevel * 2);
    const lo = {
      x: Math.max(-1, Math.floor(Math.min(...corners.map((p) => p.x)) - pad)),
      y: Math.max(-1, Math.floor(Math.min(...corners.map((p) => p.y)) - pad)),
    };
    const hi = {
      x: Math.min(width, Math.ceil(Math.max(...corners.map((p) => p.x)) + pad)),
      y: Math.min(height, Math.ceil(Math.max(...corners.map((p) => p.y)) + pad)),
    };
    const origin = project({ x: 0, y: 0 }),
      right = project({ x: 1, y: 0 }),
      bottom = project({ x: 0, y: 1 });
    const transform = () =>
      ctx.setTransform(
        right.x - origin.x,
        right.y - origin.y,
        bottom.x - origin.x,
        bottom.y - origin.y,
        origin.x,
        origin.y,
      );
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    spots = [];
    cells = new Map();
    const text = (p: XY, label: string, color: string) => {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#101821';
      ctx.strokeText(label, p.x, p.y);
      ctx.fillStyle = color;
      ctx.fillText(label, p.x, p.y);
    };
    ctx.font = '11px system-ui';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    transform();
    if (input.showGrid && game) {
      const step = Math.max(1, 2 ** Math.ceil(Math.log2(7 / size)));
      ctx.beginPath();
      ctx.rect(-0.5, -0.5, width, height);
      for (let x = Math.ceil(lo.x / step) * step; x <= hi.x; x += step) {
        if (x < 0) continue;
        ctx.moveTo(x - 0.5, -0.5);
        ctx.lineTo(x - 0.5, height - 0.5);
      }
      for (let y = Math.ceil(lo.y / step) * step; y <= hi.y; y += step) {
        if (y < 0) continue;
        ctx.moveTo(-0.5, y - 0.5);
        ctx.lineTo(width - 0.5, y - 0.5);
      }
      ctx.lineWidth = 1 / size;
      ctx.strokeStyle = game ? '#a5e7ff88' : '#86b7ab70';
      ctx.stroke();
    }
    if (input.showCoordinates && size >= 46) {
      ctx.resetTransform();
      for (let y = Math.max(0, lo.y); y <= Math.min(height - 1, hi.y); y++)
        for (let x = Math.max(0, lo.x); x <= Math.min(width - 1, hi.x); x++)
          text(project({ x: x - 0.26, y: y - 0.32 }), x + ',' + y, '#9cb8bf');
      transform();
    }
    const metrics = dungeonMapSpaceMetrics(1, edge, shared);
    const highlight = (loc: Location, color: string) => {
      const p = locationPoint(loc, edge, shared);
      ctx.fillStyle = color + '40';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2 / size;
      const detailed = !game && input.showGrid;
      const span = 1 / metrics.pitch;
      if (detailed && loc.mode === 'edge' && metrics.edgeThickness > 0) {
        ctx.save();
        ctx.translate(loc.x, loc.y);
        const [dx, dy] = vectors[['north', 'east', 'south', 'west'].indexOf(loc.direction ?? 'north')];
        ctx.rotate(Math.atan2(dx, -dy));
        traceTileEdgeTrapezoid(ctx, span, metrics.edgeThickness * span);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }
      const thin = Math.max(3 / size, (loc.mode === 'edge' ? metrics.edgeThickness : metrics.gap) * span);
      const vertical = loc.direction === 'east' || loc.direction === 'west';
      const length = detailed ? span : 1;
      const body = detailed ? metrics.tileBodySize * span : 1;
      const dx =
        loc.mode === 'map' ? width : loc.mode === 'tile' ? body : loc.mode === 'point' || vertical ? thin : length;
      const dy =
        loc.mode === 'map'
          ? height
          : loc.mode === 'tile'
            ? body
            : loc.mode === 'point' || !vertical
              ? thin
              : length;
      const x = loc.mode === 'map' ? -0.5 : p.x - dx / 2,
        y = loc.mode === 'map' ? -0.5 : p.y - dy / 2;
      ctx.fillRect(x, y, dx, dy);
      ctx.strokeRect(x, y, dx, dy);
    };
    for (const loc of input.selections) highlight(loc, '#66cfff');
    const outline = (cell: NonNullable<ViewportIndex['coverage']>['entries'][number], moving = false) => {
      const chosen = selected === cell.id;
      if (!moving && !chosen && !(cell.trigger ? input.triggers : input.collision)) return;
      const color =
        cell.conflict || cell.outside ? '#ff5171' : moving ? '#6efac9' : cell.trigger ? '#b594ff' : '#ffb74d';
      ctx.beginPath();
      for (const [x, y] of cell.outline) ctx.lineTo(cell.x + (x - 0.5) * 0.96, cell.y + (y - 0.5) * 0.96);
      ctx.closePath();
      ctx.fillStyle = color + (moving ? '77' : '28');
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = (chosen || moving ? 2.5 : 1.3) / size;
      ctx.stroke();
      const marker = index.byId.get(cell.id);
      if (!moving && marker && index.coverage?.large.has(cell.id) && (!cells.has(cell.tile) || chosen))
        cells.set(cell.tile, { marker, offset: cell.p });
    };
    if (size >= 5) index.cells(lo, hi, (c) => outline(c));
    if (drop) {
      highlight(drop.at, '#5ef6c3');
      for (const c of index.coverage?.layout(drop.marker.id, drop.at) ?? []) outline(c, true);
    }
    ctx.resetTransform();
    if (input.routes && size > 8) {
      for (const [id, points] of index.routes) {
        const m = index.byId.get(id);
        if (!m) continue;
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        const start = project(m);
        ctx.moveTo(start.x, start.y);
        for (const point of points) {
          const p = project(point);
          ctx.lineTo(p.x, p.y);
        }
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#77f5cd';
        ctx.stroke();
        ctx.setLineDash([]);
        points.forEach((point, i) => text(project(point), String(i + 1), '#77f5cd'));
      }
    }
    const visible: { m: Marker; base: XY; p: XY }[] = [];
    index.markers(lo, hi, (m) => {
      if (!input.markers && m.id !== selected && !input.names && !input.facing) return;
      const p = project(m, game ? 0 : elevation(m));
      if (p.x < -50 || p.y < -50 || p.x > w + 50 || p.y > h + 50) return;
      visible.push({ m, base: project(m), p });
    });
    visible.sort((a, b) => a.base.y - b.base.y || a.m.level - b.m.level);
    const occupied = new Set<number>();
    for (const { m, base, p } of visible) {
      const chosen = m.id === selected;
      const color = chosen ? '#ffdf75' : (input.entityTypeColors[m.type] ?? '#83cfff');
      const box = !game && size >= 12;
      const r = Math.max(2, Math.min(box ? Infinity : 14, size * (m.location.mode === 'tile' ? 0.17 : 0.095)));
      const key = Math.round(p.y / 5) * 100000 + Math.round(p.x / 5);
      if (size < 9 && occupied.has(key) && !chosen) continue;
      occupied.add(key);
      if (input.markers || chosen) {
        spots.push({ p, r: r + 3, marker: m });
        ctx.globalAlpha = m.disabled ? 0.45 : 1;
        if (!game && m.level) {
          ctx.beginPath();
          ctx.moveTo(base.x, base.y);
          ctx.lineTo(p.x, p.y);
          ctx.strokeStyle = color;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        if (!box || chosen) {
          ctx.beginPath();
          if (m.location.mode === 'tile') ctx.arc(p.x, p.y, r, 0, 2 * Math.PI);
          else ctx.rect(p.x - r, p.y - r, r * 2, r * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.strokeStyle = chosen ? 'white' : '#132733';
          ctx.lineWidth = chosen ? 3 : 1;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      if (input.facing && m.facing !== undefined && m.facing >= 0 && size > 20) {
        const [x, y] = vectors[m.facing],
          tip = project({ x: m.x + x * 0.38, y: m.y + y * 0.38 }, game ? 0 : elevation(m));
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (chosen || (input.names && size >= 38))
        text({ x: p.x, y: p.y - r - 5 }, m.label, chosen ? '#ffdf75' : '#eee');
    }
    return visible.length;
  }
  function hit(p: XY, index: ViewportIndex, projection: Projection): Hit | undefined {
    for (let i = spots.length - 1; i >= 0; i--) {
      const s = spots[i];
      if (Math.hypot(p.x - s.p.x, p.y - s.p.y) <= s.r) return { marker: s.marker };
    }
    const loc = index.pick(projection.ground(p), 'tile');
    if (loc) return cells.get(loc.y * index.width + loc.x);
  }
  return { draw, hit };
}
