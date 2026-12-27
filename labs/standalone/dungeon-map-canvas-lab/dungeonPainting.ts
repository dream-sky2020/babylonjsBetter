import { regularGrid } from '../../../core/map-document/dungeonMapDocument.regular.ts';
import type { IEntity, IComponent } from '../../../core/entity/entity.types.ts';
import { createEntityDataId } from '../../../core/entity/entity.utils.ts';
import { DungeonMapDocumentQuery, dungeonMapSpatialTargetKey as key } from '../../../core/map-document/dungeonMapDocument.query.ts';
import { DUNGEON_MAP_DIRECTION_ORDER, type DungeonMapDocumentV2 as Doc, type DungeonMapSpatialTarget as Target,
  type DungeonMapSpatialAttachmentComponent as Attachment } from '../../../core/map-document/dungeonMapDocument.types.ts';
import type { DungeonMapSelection as Slot } from '../../../core/ui/DungeonMapCanvas';

export type Cell = { x:number; y:number };
export type Brush = { name:string; entity:IEntity };
export type Change = { slot:Slot; target:Target; add?:IEntity[]; remove?:string; replace?:IComponent[] };
export type Draft = { source:Doc; label:string; changes:Change[]; shared?:number };
export type Region = { slot:Slot; entities:IEntity[] }[];
export const tile = (x:number,y:number):Slot => ({ mode:'tile',x,y });

export function raster(a:Cell,b:Cell,rectangle=false) {
  const cells:Slot[] = [];
  if (rectangle) {
    for (let y=Math.min(a.y,b.y); y<=Math.max(a.y,b.y); y++)
      for (let x=Math.min(a.x,b.x); x<=Math.max(a.x,b.x); x++) cells.push(tile(x,y));
  } else {
    const n=Math.max(Math.abs(b.x-a.x),Math.abs(b.y-a.y));
    for (let i=0;i<=n;i++) cells.push(tile(Math.round(a.x+(b.x-a.x)*i/(n||1)), Math.round(a.y+(b.y-a.y)*i/(n||1))));
  }
  return cells;
}

// Resolve translated positions from the destination topology, never from copied IDs.
export function resolveSlot(q:DungeonMapDocumentQuery, slot:Slot):Target {
  const { x,y,mode,direction }=slot;
  const g=q.document.grid;
  if (mode==='map') throw Error('请先选择地图内的空间。');
  if (mode==='point' && x>=0 && y>=0 && x<=g.width && y<=g.height) {
    const index=Math.min(y,g.height-1)*g.width+Math.min(x,g.width-1);
    const corner=y===g.height ? (x===g.width ? 2 : 3) : (x===g.width ? 1 : 0);
    const r=regularGrid(g);
    return {kind:'point',pointId:r ? r.pointId(r.corner(index,corner)) : g.tilePoints[index][corner]};
  }
  const tileId=q.getTileIdAt(x,y);
  if (tileId && mode==='tile') return {kind:'tile',tileId};
  const side=tileId && direction ? q.getSide(tileId,direction) : undefined;
  if (side && mode==='edge') return {kind:'side',sideId:side.id};
  if (side && mode==='shared') return {kind:'edge',edgeId:side.edgeId};
  throw Error('目标超出地图或空间无效，未修改任何数据。');
}


export function flood(q:DungeonMapDocumentQuery,start:Cell) {
  const first=q.getTileIdAt(start.x,start.y);
  if (!first) return [];
  const signature=(id:string) => {
    const types=q.getEntitiesAt({kind:'tile',tileId:id}).map(e=>e.entityType).sort();
    return JSON.stringify(types);
  };
  const seed=signature(first), seen=new Set([first]), queue=[first], result:Slot[]=[];
  const blocks=(target:Target) => q.getEntitiesAt(target).some(e=>e.enabled!==false &&
    q.getComponents(e.id,'spatial-collider').some(c=>c.enabled!==false && c.response==='block'));
  for (let i=0;i<queue.length;i++) {
    const id=queue[i], index=q.indexes.tileIndexById.get(id)!, w=q.document.grid.width;
    result.push(tile(index%w,Math.floor(index/w)));
    for (const dir of DUNGEON_MAP_DIRECTION_ORDER) {
      const neighbor=q.getNeighborTileId(id,dir);
      if (!neighbor || seen.has(neighbor)) continue;
      const edge=q.getEdge(id,dir)!;
      if (blocks({kind:'edge',edgeId:edge.id}) || edge.sideIds.some(sideId=>blocks({kind:'side',sideId}))) continue;
      seen.add(neighbor);
      if (signature(neighbor)===seed) queue.push(neighbor);
    }
  }
  return result;
}

function distinct(q:DungeonMapDocumentQuery,slots:Slot[]) {
  const unique=new Map<string,Change>();
  for (const slot of slots) {
    const target=resolveSlot(q,slot);
    if (!unique.has(key(target))) unique.set(key(target),{slot,target});
  }
  return [...unique.values()];
}

export function copyRegion(q:DungeonMapDocumentQuery,slots:Slot[]):Region {
  if (!slots.length) throw Error('先框选要复制的空间。');
  const x=slots.reduce((v,s)=>Math.min(v,s.x),Infinity),y=slots.reduce((v,s)=>Math.min(v,s.y),Infinity);
  return distinct(q,slots).map(({target,slot})=>({
    slot:{...slot,x:slot.x-x,y:slot.y-y}, entities:q.getContainerAt(target).entities,
  }));
}

// All attachments of one copied entity share one new ID inside this paste only.
function cloneGroup(entities:IEntity[]) {
  const ids=new Map<string,string>();
  for (const entity of entities) {
    ids.set(entity.id,createEntityDataId('entity'));
    for (const c of entity.components) ids.set(c.id,createEntityDataId('component'));
  }
  const result=new Map<string,IEntity>();
  for (const entity of entities) {
    if (result.has(entity.id)) continue;
    const clone=structuredClone(entity);
    clone.id=ids.get(entity.id)!;
    const remap=(obj:Record<string,unknown>)=>{
      for (const [field,value] of Object.entries(obj)) {
        if (typeof value==='string' && /(?:entity|component)Id$/i.test(field) && ids.has(value)) obj[field]=ids.get(value);
        else if (value && typeof value==='object') remap(value as Record<string,unknown>);
      }
    };
    for (const c of clone.components) { c.id=ids.get(c.id)!; remap(c); }
    result.set(entity.id,clone);
  }
  return result;
}

export function pasteRegion(q:DungeonMapDocumentQuery,region:Region,anchor:Cell):Draft {
  const clones=cloneGroup(region.flatMap(r=>r.entities));
  const changes:Change[]=[], seen=new Set<string>();
  for (const part of region) {
    const slot={...part.slot,x:part.slot.x+anchor.x,y:part.slot.y+anchor.y};
    const target=resolveSlot(q,slot);
    if (seen.has(key(target))) throw Error('粘贴位置在循环边界重叠，请换一个落点。');
    seen.add(key(target));
    if (target.kind==='edge') slot.sharedEdgeId=target.edgeId;
    if (target.kind==='point') slot.sharedPointId=target.pointId;
    const add=part.entities.map(e=>clones.get(e.id)!);
    if (add.length) changes.push({slot,target,add});
  }
  return {source:q.document,label:'粘贴区域',changes};
}

export function paintCells(q:DungeonMapDocumentQuery, slots:Slot[], brush:Brush, erase:boolean, label:string):Draft {
  const changes:Change[]=[];
  for (const change of distinct(q,slots)) {
    const {target}=change;
    if (target.kind!=='tile') throw Error('画笔仅用于格子。');
    const existing=q.getEntitiesAt(target).filter(e=>e.entityType===brush.entity.entityType);
    if (erase) {
      if (!existing.length) continue;
      change.remove=existing[existing.length-1].id;
    } else {
      if (existing.length) continue;
      change.add=[cloneGroup([brush.entity]).get(brush.entity.id)!];
    }
    changes.push(change);
  }
  return {source:q.document,changes,label:label+' · '+brush.name};
}

export function pasteProperties(q:DungeonMapDocumentQuery, slots:Slot[], source:IEntity, selectedId:string | undefined,
  patch:(from:IComponent,to:IComponent)=>IComponent):Draft {
  const changes:Change[]=[], touched=new Set<string>();
  let shared=0;
  for (const change of distinct(q,slots)) {
    const matches=q.getContainerAt(change.target).entities.filter(e=>e.entityType===source.entityType);
    const entity=matches.length===1 ? matches[0] : matches.find(e=>e.id===selectedId);
    if (!entity) throw Error('每个目标需要一个同类型实体。存在多个时请单独选中目标实体。');
    if (touched.has(entity.id)) continue;
    touched.add(entity.id);
    const replace:IComponent[]=[];
    for (const from of source.components) {
      const compatible=(c:IComponent)=>c.type===from.type && c.slot===from.slot && c.version===from.version;
      const targets=entity.components.filter(compatible);
      if (targets.length!==1 || source.components.filter(compatible).length!==1) continue;
      const next=patch(from,targets[0]);
      if (JSON.stringify(next)!==JSON.stringify(targets[0])) replace.push(next);
    }
    if (replace.length) {
      const mounts=q.getComponents<Attachment>(entity.id,'spatial-attachment');
      if (mounts.length>1 || mounts.some(a=>a.targets.length>1)) shared++;
      changes.push({...change,replace});
    }
  }
  return {source:q.document,changes,shared,label:'粘贴属性'};
}

// Build one immutable Store command. A large fill copies each affected table only once.
export function applyDraft(doc:Doc,draft:Draft):Doc {
  if (doc!==draft.source) throw Error('地图已变化，请重新预览。');
  if (!draft.changes.length) return doc;
  const additions=new Map<string,{entity:IEntity; targets:Target[]}>();
  const removals=new Map<string,Set<string>>(), replacements=new Map<string,IComponent>();
  for (const {target,add,remove,replace} of draft.changes) {
    for (const entity of add ?? []) {
      const group=additions.get(entity.id) ?? {entity,targets:[]};
      group.targets.push(target); additions.set(entity.id,group);
    }
    if (remove) {
      const set=removals.get(remove) ?? new Set<string>();
      set.add(key(target)); removals.set(remove,set);
    }
    for (const component of replace ?? []) replacements.set(component.id,component);
  }
  const next={...doc,components:{...doc.components}};
  const deleted=new Set<string>();
  if (removals.size) {
    const rows=(doc.components['spatial-attachment'] ?? []) as Attachment[];
    next.components['spatial-attachment']=rows.flatMap(row=>{
      const remove=removals.get(row.entityId);
      if (!remove) return [row];
      const targets=row.targets.filter(t=>!remove.has(key(t)));
      if (targets.length) return [{...row,targets}];
      deleted.add(row.entityId); return [];
    });
    // 同一实体可以通过其他挂载组件继续存在。
    if (deleted.size) for (const row of next.components['spatial-attachment']) deleted.delete(row.entityId);
  }
  if (deleted.size || replacements.size || removals.size) {
    for (const [type,rows] of Object.entries(next.components)) {
      const kept=rows.filter(row=>!deleted.has(row.entityId)).map(row=>{
        const replacement=replacements.get(row.id);
        return replacement ? {...replacement,entityId:row.entityId} : row;
      });
      if (kept.length) next.components[type]=kept;
      else delete next.components[type];
    }
  }
  if (deleted.size || additions.size) next.entities=doc.entities.filter(e=>!deleted.has(e.id));
  const copied=new Set<string>();
  function append(type:string,row:Doc['components'][string][number]) {
    if (!copied.has(type)) {
      next.components[type]=[...(next.components[type] ?? [])]; copied.add(type);
    }
    next.components[type].push(row);
  }
  for (const {entity,targets} of additions.values()) {
    const {components,...identity}=entity;
    next.entities.push(identity);
    for (const component of components) if (component.type!=='spatial-attachment')
      append(component.type,{...component,entityId:entity.id});
    append('spatial-attachment',{id:createEntityDataId('component'),type:'spatial-attachment',entityId:entity.id,version:1,targets});
  }
  return next;
}
