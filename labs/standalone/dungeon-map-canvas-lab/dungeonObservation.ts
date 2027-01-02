import { cornerOutline, isOpenCorners } from '../../../core/dungeon-space/index.ts';
import { viewportGrid } from '../../../core/map-document/dungeonMapDocument.projection.ts';
import type { IEntity, IEntityContainer } from '../../../core/entity/entity.types.ts';
import type { DungeonMapData } from '../../../core/map/dungeonMap.types.ts';
import type { DungeonMapSelection as Slot } from '../../../core/ui/DungeonMapCanvas';
import { gridRange, type Grid } from '../../../core/ui/dungeonViewport.ts';
import type { View } from '../../../core/ui/useDungeonViewport';

export const spaces = { tile: '格子', edge: '单格边', shared: '公用边', point: '公用点' };
export const categories = { object: '空间物体', agent: 'Agent', event: '交互事件', portal: '出入口', other: '其他实体' };
export const presets = { all: '综合视图', structure: '空间结构', entities: '实体分布', collision: '碰撞检查',
  interaction: '交互检查', portal: '传送网络', issues: '数据诊断' };
export type Preset = keyof typeof presets;
export type Space = keyof typeof spaces;
export type Category = keyof typeof categories;
export const spaceKeys = Object.keys(spaces) as Space[];
export const categoryKeys = Object.keys(categories) as Category[];
export const defaultOpacity = { tile: 1, edge: 1, shared: 1, point: 1 };

export function category(entity: IEntity): Category {
  switch (entity.entityType) {
    case 'dungeon-agent': return 'agent';
    case 'spatial-object': return 'object';
    case 'interaction-point': return 'event';
    case 'dungeon-entrance':
    case 'dungeon-exit': return 'portal';
    default: return 'other';
  }
}

export function includeEntity(entity: IEntity, preset: Preset, hidden: Category[]) {
  if (hidden.includes(category(entity))) return false;
  const has = (...types: string[]) => entity.enabled !== false &&
    entity.components.some(c => c.enabled !== false && types.includes(c.type));
  switch (preset) {
    case 'structure': return ['tile','tile-edge','shared-edge','shared-point'].includes(entity.entityType);
    case 'collision': return has('spatial-collider');
    case 'interaction': return has('event', 'spatial-interaction');
    case 'portal': return has('dungeon-entrance', 'dungeon-exit');
    case 'issues': return entity.enabled === false || entity.components.some(c => c.enabled === false ||
      (c.type === 'dungeon-exit' && (!c.targetEntranceId || !c.targetMapPresetKey)));
    case 'entities': return !['tile','tile-edge','shared-edge','shared-point'].includes(entity.entityType);
    default: return true;
  }
}

const vectors = { north: [0,-1], east: [1,0], south: [0,1], west: [-1,0] };
export function slotPosition(slot: Slot, grid: Grid, cell: number, thickness: number) {
  const { originX, originY, pitch } = grid;
  const gap = pitch - cell;
  if (slot.mode === 'map') return { x: originX + (grid.cols * pitch - gap) / 2, y: originY + (grid.rows * pitch - gap) / 2 };
  if (slot.mode === 'point') return { x: originX + slot.x * pitch - gap / 2, y: originY + slot.y * pitch - gap / 2 };
  const [dx,dy] = slot.direction ? vectors[slot.direction] : [0,0];
  const distance = slot.mode === 'shared' ? pitch / 2 : (cell - thickness) / 2;
  return { x: originX + slot.x * pitch + cell / 2 + dx * distance, y: originY + slot.y * pitch + cell / 2 + dy * distance };
}

type Mark = { slot: Slot; entities: IEntity[] };
export function buildMarks(map: DungeonMapData) {
  const marks: Mark[] = [];
  const buckets = new Map<number, Mark[]>();
  function add(data: IEntityContainer | undefined, slot: Slot) {
    if (!data?.entities.length) return;
    const mark = { slot, entities: data.entities };
    const key = slot.y * (map.width + 1) + slot.x;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(mark);
    else buckets.set(key, [mark]);
    marks.push(mark);
  }
  const view = viewportGrid(map);
  const selected = <T,>(values:readonly T[], kind:'tiles'|'edges'|'points') =>
    view ? [...view.attached[kind]].sort((a,b)=>a-b).map(i=>values[i]) : values;
  for (const tile of selected(map.tiles,'tiles')) {
    const { x,y } = tile;
    if (tile.data) add(tile.data, { x,y,mode:'tile' });
    for (const direction of Object.keys(vectors) as (keyof typeof vectors)[]) {
      const data = tile.edges[direction].data;
      if (data) add(data, { x,y,mode:'edge',direction });
    }
  }
  for (const edge of selected(map.sharedEdges ?? [],'edges')) {
    if (!edge.edge.data?.entities.length) continue;
    const seen = new Set<string>();
    for (const side of edge.sides) {
      const [dx, dy] = vectors[side.direction];
      const key = [2 * side.x + dx, 2 * side.y + dy].join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      add(edge.edge.data, { mode:'shared', ...side, sharedEdgeId:edge.id });
    }
  }
  for (const point of selected(map.sharedPoints ?? [],'points')) {
    if (!point.point.data?.entities.length) continue;
    for (const p of point.positions) add(point.point.data, { mode:'point', x:p.gridX, y:p.gridY, sharedPointId:point.id });
  }
  return { marks, buckets };
}

export function observationLabel(entity: IEntity, preset: Preset, label: string) {
  const active = (type: string) => entity.components.find(c => c.type === type && c.enabled !== false);
  if (preset === 'portal') {
    const exit = active('dungeon-exit');
    return exit ? '→ ' + [exit.targetMapPresetKey, exit.targetEntranceId].join(' / ') : '入口 ' + active('dungeon-entrance')?.entranceId;
  }
  if (preset === 'collision') {
    const body = active('spatial-body');
    return [active('spatial-collider')?.response === 'block' ? '阻挡' : '非阻挡',
      body?.mobility === 'movable' ? '可移动' : '', body?.pushable ? '可推动' : ''].filter(Boolean).join(' · ');
  }
  if (preset === 'interaction') {
    const action = active('spatial-interaction')?.onPlayerPush;
    return ({ block:'阻挡', swap:'换位', push:'推动', redirect:'导向', guide:'导向' } as Record<string,string>)[String(action)]
      ?? String(active('event')?.trigger ?? action ?? label);
  }
  if (preset === 'issues') return entity.enabled === false ? '实体停用' :
    entity.components.some(c => c.enabled === false) ? '组件停用' : '出口未配置';
  return entity.name || label;
}

export type DetailOptions = {
  cell: number; thickness: number; preset: Preset; hidden: Category[]; opacity: Record<Space, number>;
  isolated?: Slot; index: ReturnType<typeof buildMarks>;
  entityLabel: (type: string) => string;
  colors: Record<string,string>;
};

export function drawDetails(ctx: CanvasRenderingContext2D, view: View, grid: Grid, options: DetailOptions) {
  const { cell, thickness, isolated, preset, hidden, opacity, index } = options;
  const inspect = ['issues','portal','interaction','collision'].includes(preset);
  if (!inspect && !isolated) return;
  const scale = view.scale, px = cell * scale;
  const left = view.x - view.width / (2 * scale), top = view.y - view.height / (2 * scale);
  const range = gridRange({ left, top, right:left + view.width / scale, bottom:top + view.height / scale }, grid);
  const gap = grid.pitch - cell;
  ctx.scale(1 / scale, 1 / scale);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = '12px "Microsoft YaHei", sans-serif';
  function drawMark({ slot, entities }: Mark) {
    if (slot.mode === 'map' || !opacity[slot.mode] || (!gap && (slot.mode === 'shared' || slot.mode === 'point'))) return;
    const visible = entities.filter(entity => includeEntity(entity, preset, hidden));
    const entity = visible[0];
    if (!entity) return;
    const pos = slotPosition(slot, grid, cell, thickness);
    const x = pos.x * scale, y = pos.y * scale;
    const color = options.colors[entity.entityType] ?? '#91baff';
    ctx.globalAlpha = opacity[slot.mode];
    if (preset === 'collision') {
      for (const item of visible) for (const c of item.components) {
        if (c.type !== 'spatial-collider' || c.enabled === false || (Array.isArray(c.cells) && c.cells.some(p => p.x || p.y))) continue;
        ctx.beginPath();
        if (slot.mode === 'tile' && isOpenCorners(c.openCorners)) {
          cornerOutline(c.openCorners).forEach(([u, v], i) => {
            const a = x + (u - .5) * px, b = y + (v - .5) * px;
            if (i) ctx.lineTo(a, b);
            else ctx.moveTo(a, b);
          });
          ctx.closePath();
        } else if (slot.mode === 'point') ctx.arc(x, y, Math.max(2, thickness * scale / 2), 0, 2 * Math.PI);
        else if (slot.direction) {
          const vertical = vectors[slot.direction][0] !== 0;
          const w = vertical ? thickness * scale : px, h = vertical ? px : thickness * scale;
          ctx.rect(x - w / 2, y - h / 2, w, h);
        }
        const trigger = c.response === 'trigger';
        ctx.fillStyle = trigger ? '#54cbe83b' : '#ff765340';
        ctx.strokeStyle = trigger ? '#54cbe8' : '#ff9c76';
        ctx.lineWidth = 1.5;
        ctx.fill(); ctx.stroke();
      }
    }
    if (px < 32) {
      ctx.beginPath(); ctx.arc(x,y,2.5,0,Math.PI*2);
      ctx.fillStyle = preset === 'issues' ? '#ff9466' : color;
      ctx.fill();
      return;
    }
    const text = observationLabel(entity, preset, options.entityLabel(entity.entityType)) + (visible.length > 1 ? ' +' + (visible.length-1) : '');
    const limit = Math.max(30, Math.min(240, px * (slot.mode === 'tile' ? .76 : .58)));
    const line = (value: string, yPos: number, ink: string) => {
      let s = value.slice(0, 48);
      while (s.length > 1 && ctx.measureText(s).width > limit - 12) s = s.slice(0,-1);
      if (s.length < value.length) s += '…';
      const width = ctx.measureText(s).width + 10;
      ctx.fillStyle = '#10181fee'; ctx.fillRect(x-width/2,yPos-9,width,18);
      ctx.fillStyle = ink; ctx.fillText(s,x,yPos);
    };
    line(text, y, '#fff');
  }
  if (inspect) {
    if (index.marks.length < (range.x1-range.x0+1)*(range.y1-range.y0+1)) {
      for (const mark of index.marks) if (mark.slot.x >= range.x0 && mark.slot.x <= range.x1 && mark.slot.y >= range.y0 && mark.slot.y <= range.y1) drawMark(mark);
    } else for (let y=range.y0; y<=range.y1; y++) for (let x=range.x0; x<=range.x1; x++) {
      index.buckets.get(y * (grid.cols+1) + x)?.forEach(drawMark);
    }
  }
  ctx.globalAlpha = 1;
  if (isolated) {
    const pos = slotPosition(isolated, grid, cell, thickness);
    const vertical = isolated.direction === 'east' || isolated.direction === 'west';
    const thin = isolated.mode === 'edge' ? thickness : gap;
    const w = (isolated.mode === 'point' || vertical ? thin : cell) * scale;
    const h = (isolated.mode !== 'tile' && !vertical ? thin : cell) * scale;
    ctx.beginPath();
    ctx.rect(left*scale, top*scale, view.width, view.height);
    ctx.rect(pos.x*scale-w/2-3, pos.y*scale-h/2-3, w+6, h+6);
    ctx.fillStyle = '#06090de0'; ctx.fill('evenodd');
  }
}
