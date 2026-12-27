import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { IComponent, IEntity } from '@/core/entity';
import type { DungeonMapCanvasProps, DungeonMapSelection as Slot } from '@/core/ui/DungeonMapCanvas';
import type { ViewportControls } from '@/core/ui/useDungeonViewport';
import { componentRegistry, createEntityFromDefinition, entityTypeRegistry } from '@/tools/entity-container-editor';
import { valueAtPath, valueWithPath, type DungeonMapCanvasLabViewModel } from './DungeonMapCanvasLabActivity';
import { slotPosition } from './dungeonObservation';
import type { useMapObservation } from './useMapObservation';
import { applyDraft, copyRegion, flood, paintCells, pasteProperties, pasteRegion, raster, tile,
  type Brush, type Cell, type Draft, type Region } from './dungeonPainting';
import './dungeon-painting.css';

const tools = {select:'选择',brush:'画笔',rectangle:'矩形',fill:'填充',erase:'擦除',pick:'吸管',paste:'粘贴区域'};
type Tool=keyof typeof tools;
const shortcuts:Record<string,Tool>={v:'select',b:'brush',r:'rectangle',g:'fill',e:'erase',i:'pick'};
const libraryKey='dungeon-map-canvas-lab:brushes:v1';
function builtins() {
  return ['spatial-object','obstacle','interaction-point','dungeon-agent'].map(type=>{
    const definition=entityTypeRegistry.get(type)!;
    return {name:definition.label,entity:createEntityFromDefinition(definition)};
  });
}
function readBrushes():Brush[] {
  try {
    const data=JSON.parse(localStorage.getItem(libraryKey) ?? '[]');
    return Array.isArray(data) ? data.filter(b=>b && typeof b.name==='string' &&
      (b.entity && Array.isArray(b.entity.components) && entityTypeRegistry.get(b.entity.entityType))) : [];
  } catch { return []; }
}
function patchFields(from:IComponent,to:IComponent) {
  const def=componentRegistry.get(from.type);
  if (!def?.batch?.edit) return to;
  let result=to;
  for (const field of def.fields) {
    if (!field.batch?.editable) continue;
    const value=valueAtPath(from,field.path);
    if (value!==undefined) result=valueWithPath(result,field.path,structuredClone(value));
  }
  return result;
}
type Stroke={first:Cell;last:Cell;cells:Map<number,Slot>; source:Draft['source']};

export function useMapPainting(model:DungeonMapCanvasLabViewModel, controls:ViewportControls,
  observation:ReturnType<typeof useMapObservation>) {
  const {mapDocument,documentQuery:q,mapStore,canvasSelections,selectedEntity,pendingMutationPlan}=model;
  const [open,setOpen]=useState(false);
  const [tool,setTool]=useState<Tool>('select');
  const [library,setLibrary]=useState<Brush[]>(readBrushes);
  const defaults=useMemo(builtins,[]);
  const [sample,setSample]=useState<Brush>();
  const [choice,setChoice]=useState('0');
  const [region,setRegion]=useState<Region>();
  const [properties,setProperties]=useState<IEntity>();
  const [draft,setDraft]=useState<Draft>();
  const [message,setMessage]=useState('');
  const [naming,setNaming]=useState(false);
  const [name,setName]=useState('');
  const [error,setError]=useState(false);
  const stroke=useRef<Stroke|undefined>(undefined);
  const marks=useRef<Slot[]>([]);
  const frame=useRef<number|undefined>(undefined);
  const current=choice==='sample' ? sample : [...defaults,...library][Number(choice)];
  const brush=current ?? defaults[0];
  const active=model.entityViewMode==='overview' && !observation.isolated && !!mapDocument && !!q;
  const visible=open && active;
  const redraw=(items:Slot[])=>{
    marks.current=items;
    if (frame.current===undefined) frame.current=requestAnimationFrame(()=>{
      frame.current=undefined;controls.refreshOverlay?.();
    });
  };
  const report=(text:string,bad=false)=>{setMessage(text);setError(bad);};
  const attempt=(fn:()=>void)=>{
    try { fn(); } catch (e) { report(e instanceof Error ? e.message : String(e),true); }
  };
  const reset=()=>{
    stroke.current=undefined;redraw([]);setDraft(undefined);setNaming(false);report('');
  };
  const choose=(next:Tool)=>{
    reset();setTool(next);
    if (next!=='select' && model.selectionMode!=='tile') model.changeSelectionMode('tile');
  };
  useEffect(()=>()=>{if (frame.current!==undefined) cancelAnimationFrame(frame.current);},[]);
  useLayoutEffect(()=>{
    stroke.current=undefined; marks.current=[];
    if (draft && (draft.source!==mapDocument || !active || pendingMutationPlan)) {
      setDraft(undefined);report('地图或编辑状态已变化，预览已取消。',true);
    }
    if (!active || pendingMutationPlan) setTool('select');
  },[mapDocument,active,pendingMutationPlan]);
  useEffect(()=>{setTool('select');setNaming(false);setMessage('');},[model.activePresetKey]);

  const validate=(plan:Draft)=>{
    if (mapStore?.getDocument()!==plan.source || pendingMutationPlan || !q) throw Error('编辑状态已变化，请重新操作。');
    const entrances=new Set((plan.source.components['dungeon-entrance'] ?? []).map(c=>String(c.entranceId ?? c.entityId)));
    const checked=new Set<string>();
    for (const change of plan.changes) {
      if (!observation.props.canPick(change.slot)) throw Error('目标位于隐藏或锁定图层，请先调整图层。');
      const kind=change.slot.mode==='edge'?'tile-edge':change.slot.mode==='shared'?'shared-edge':change.slot.mode==='point'?'shared-point':'tile';
      for (const e of change.add ?? []) {
        const def=entityTypeRegistry.get(e.entityType);
        if (!def?.batch?.create || !def.allowedContainers.includes(kind)) throw Error('类型不能批量放置在这里：'+e.entityType);
        if (def.allowMultiplePerContainer===false && q.getEntitiesAt(change.target).some(v=>v.entityType===e.entityType)) throw Error('目标已包含唯一类型：'+def.label);
        if ((def.requiredComponents ?? []).some(type=>!e.components.some(c=>c.type===type))) throw Error('预制体缺少必需组件。');
        if (checked.has(e.id)) continue;
        checked.add(e.id);
        for (const c of e.components) {
          if (c.type==='dungeon-entrance') {
            const id=String(c.entranceId ?? e.id);
            if (entrances.has(id)) throw Error('入口 ID 重复，请取消选择该入口后再复制。');
            entrances.add(id);
          }
          if (c.type!=='legacy-data' && !componentRegistry.canAttachTo(c.type,e.entityType)) throw Error('不兼容的组件：'+c.type);
        }
      }
      if (change.remove) {
        const e=q.getEntitySnapshot(change.remove);
        if (!e || !entityTypeRegistry.get(e.entityType)?.batch?.delete) throw Error('此类型不支持批量擦除。');
        if (observation.props.filterContainer && !observation.props.filterContainer({entities:[e]})) throw Error('目标实体被隐藏，请先恢复显示。');
      }
    }
  };
  const commit=(plan:Draft)=>{
    validate(plan);
    mapStore!.execute({ label:plan.label,apply:doc=>applyDraft(doc,plan) });
    setDraft(undefined);redraw([]);
    report(plan.label+' · 已更新 '+plan.changes.length+' 处');
    if (tool==='paste') setTool('select');
  };
  const preview=(plan:Draft, immediate=false)=>{
    if (!plan.changes.length) {report('没有变化。检查同类占位、目标类型或可批量编辑的属性。');return;}
    if (immediate && plan.changes.length===1) {commit(plan);return;}
    validate(plan);setDraft(plan);report('');
  };
  const copy=()=>{
    if (!q) return;
    const data=copyRegion(q,canvasSelections);
    setRegion(data);report('已复制 '+data.length+' 个空间 · 粘贴时点击左上角落点');
  };
  const copyProps=()=>{
    if (!selectedEntity || canvasSelections.length!==1) throw Error('请在属性面板选择一个源实体。');
    setProperties(structuredClone(selectedEntity));report('已复制属性 · '+(selectedEntity.name || selectedEntity.entityType));
  };
  const pasteProps=()=>{
    if (!properties || !q || !canvasSelections.length) throw Error('先复制属性并选择目标。');
    preview(pasteProperties(q,canvasSelections,properties,canvasSelections.length===1 ? selectedEntity?.id : undefined,patchFields));
  };
  const sampleEntity=(entity:IEntity)=>{
    const def=entityTypeRegistry.get(entity.entityType);
    if (!def?.batch?.create || !def.allowedContainers.includes('tile')) throw Error('此实体不支持批量绘制到格子。');
    const copy=structuredClone(entity);
    for (const c of copy.components) if (c.type==='spatial-collider' && ['boundary','point'].includes(String(c.shape))) c.shape='disc';
    setSample({name:entity.name || def.label,entity:copy});setChoice('sample');choose('brush');report('已取样，可直接绘制或存入预制体库。');
  };
  const pick=(cell:Cell)=>{
    if (!q) return;
    const tileId=q.getTileIdAt(cell.x,cell.y)!;
    const entities=q.getContainerAt({kind:'tile',tileId}).entities;
    const visible=observation.props.filterContainer ? observation.props.filterContainer({entities})?.entities : entities;
    const entity=visible?.find(e=>e.entityType===brush.entity.entityType) ?? visible?.at(-1);
    if (!entity) throw Error('这里没有可见实体。');
    sampleEntity(entity);
  };
  const onPaint:NonNullable<DungeonMapCanvasProps['onPaint']>=(phase,cell)=>{
    if (draft || pendingMutationPlan || !q || !mapDocument) return;
    if (phase==='cancel') {stroke.current=undefined;redraw([]);return;}
    if (phase==='hover') {
      if (!cell) redraw([]);
      else if (tool==='paste' && region) redraw(region.map(r=>({...r.slot,x:r.slot.x+cell.x,y:r.slot.y+cell.y})));
      else redraw([tile(cell.x,cell.y)]);
      return;
    }
    if (phase==='start' && cell) {
      if (!observation.props.canPick(tile(cell.x,cell.y)) && tool!=='paste') {report('请先显示并解锁格子图层。',true);return;}
      stroke.current={first:cell,last:cell,cells:new Map(),source:mapDocument};
    }
    const path=stroke.current;
    if (!path || path.source!==mapDocument) return;
    const end=cell ?? path.last;
    if (tool==='rectangle') {
      path.cells.clear();
      for (const s of raster(path.first,end,true)) path.cells.set(s.y*model.mapWidth+s.x,s);
    } else if (tool==='brush' || tool==='erase') {
      for (const s of raster(path.last,end)) path.cells.set(s.y*model.mapWidth+s.x,s);
    }
    path.last=end;
    if (phase!=='end') {
      if (path.cells.size) redraw([...path.cells.values()]);
      return;
    }
    stroke.current=undefined;redraw([]);
    attempt(()=>{
      if (tool==='pick') return pick(end);
      if (tool==='paste' && region) return preview(pasteRegion(q,region,end));
      const slots=tool==='fill' ? flood(q,path.first) : [...path.cells.values()];
      preview(paintCells(q,slots,brush,tool==='erase',tools[tool]),tool==='brush' && slots.length===1);
    });
  };
  const paintDetails:NonNullable<DungeonMapCanvasProps['paintDetails']>=(ctx,view,grid)=>{
    ctx.save();observation.props.paintDetails(ctx,view,grid);ctx.restore();
    if (!visible) return;
    const cell=model.cellSize, thin=cell*model.edgeThicknessRatio;
    ctx.fillStyle=tool==='erase'?'#ff785457':'#60ccff50';
    ctx.strokeStyle=tool==='erase'?'#ff9e81':'#91ddff';
    ctx.lineWidth=1.5/view.scale;
    for (const slot of draft ? draft.changes.map(change=>change.slot) : marks.current) {
      const {x,y}=slotPosition(slot,grid,cell,thin);
      const vertical=slot.direction==='east'||slot.direction==='west';
      const size=Math.max(3/view.scale,slot.mode==='edge'?thin:grid.pitch-cell);
      const w=slot.mode==='point'||vertical?size:cell, h=slot.mode!=='tile'&&!vertical?size:cell;
      ctx.fillRect(x-w/2,y-h/2,w,h);ctx.strokeRect(x-w/2,y-h/2,w,h);
    }
  };

  useEffect(()=>{
    if (!visible || pendingMutationPlan) return;
    const keydown=(e:KeyboardEvent)=>{
      if (e.defaultPrevented || e.altKey || e.isComposing || e.repeat ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true],[role=dialog]'))) return;
      const key=e.key.toLowerCase(), ctrl=e.ctrlKey||e.metaKey;
      if (stroke.current) return;
      if (key==='escape') {
        if (draft || naming) reset(); else choose('select');
      } else if (draft) {
        if (key!=='enter') return;
        attempt(()=>commit(draft));
      } else if (ctrl && key==='c' && !window.getSelection()?.toString()) attempt(e.shiftKey?copyProps:copy);
      else if (ctrl && key==='v') {
        if (e.shiftKey) attempt(pasteProps); else if (region) choose('paste'); else return;
      } else if (ctrl && (key==='z'||key==='y')) {
        if (key==='y'||e.shiftKey) mapStore?.redo();else mapStore?.undo();
      } else if (!ctrl && shortcuts[key]) choose(shortcuts[key]);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown',keydown,true);
    return ()=>window.removeEventListener('keydown',keydown,true);
  });

  const save=(items:Brush[])=>{
    localStorage.setItem(libraryKey,JSON.stringify(items));setLibrary(items);
  };
  const instructions:Record<Tool,string>={
    select:'左键选择或框选 · Shift 追加 · Ctrl+C 复制区域',
    brush:'拖动连续绘制 · 单格直接提交 · 已有同类实体时跳过',
    rectangle:'从一个角拖到对角，绘制实心矩形',
    erase:'每格只移除最后一个同类型实体的挂载',
    fill:'填充实体类型相同的四向连通区 · 阻挡边截止',
    pick:'点击格子取实体 · 同类型优先',
    paste:'点击左上角落点 · 追加独立实体，不清空已有实体',
  };
  const toggle=active && <button className="paint-toggle" aria-pressed={open} disabled={!!pendingMutationPlan}
    onClick={()=>{choose('select');setOpen(!open);}}>制作</button>;
  const panel=visible && <section className="paint-panel" aria-label="地图制作">
    {draft && <div className="paint-row paint-preview" role="status">
      <strong>预览 · {draft.label}</strong>
      <span>{draft.changes.length} 处
        {' · 新挂载 '+draft.changes.reduce((n,c)=>n+(c.add?.length ?? 0),0)}
        {' · 移除 '+draft.changes.filter(c=>c.remove).length}
        {' · 组件 '+draft.changes.reduce((n,c)=>n+(c.replace?.length ?? 0),0)}</span>
      {!!draft.shared && <strong>{draft.shared} 个共享实体的其他挂载也会更新</strong>}
      <button onClick={reset}>取消 Esc</button>
      <button className="paint-apply" onClick={()=>attempt(()=>commit(draft))}>确认提交 Enter</button>
    </div>}
    <fieldset style={{visibility:draft ? "hidden" : "visible"}} disabled={!!pendingMutationPlan || !!draft}>
      <div className="paint-row">
        {Object.entries(shortcuts).map(([key,id])=><button key={id} aria-pressed={tool===id}
          title={instructions[id]} onClick={()=>choose(id)}>{tools[id]} <kbd>{key.toUpperCase()}</kbd></button>)}
        <select aria-label="地牢预制体库" value={choice} onChange={e=>{
          setChoice(e.target.value);choose(tool==='select'||tool==='paste'?'brush':tool);
        }}>
          <optgroup label="实体">{defaults.map((b,i)=><option key={i} value={i}>{b.name}</option>)}</optgroup>
          {sample && <option value="sample">取样 · {sample.name}</option>}
          {!!library.length && <optgroup label="我的预制体">{library.map((b,i)=><option key={i} value={i+defaults.length}>{b.name}</option>)}</optgroup>}
        </select>
        <button disabled={!selectedEntity || canvasSelections.length!==1} onClick={()=>attempt(()=>sampleEntity(selectedEntity!))}>取选中实体</button>
        <button onClick={()=>{setName(brush.name);setNaming(!naming);}}>存为预制体</button>
        {Number(choice)>=defaults.length && <button onClick={()=>attempt(()=>{
          save(library.filter((_,i)=>i!==Number(choice)-defaults.length));setChoice('0');report('已从本地库移除');
        })}>移出库</button>}
      </div>
      {naming && <form className="paint-row" onSubmit={e=>{e.preventDefault();attempt(()=>{
        if (!name.trim() || library.some(b=>b.name===name.trim())) throw Error('请输入不重复的名称。');
        save([...library,{...brush,name:name.trim()}]);setChoice(String(defaults.length+library.length));setNaming(false);report('已保存到本机预制体库');
      });}}>
        <input aria-label="预制体名称" autoFocus value={name} onChange={e=>setName(e.target.value)} />
        <button type="submit">保存到本机</button><button type="button" onClick={()=>setNaming(false)}>取消</button>
      </form>}
      <div className="paint-row">
        <button disabled={!canvasSelections.length} onClick={()=>attempt(copy)} title="Ctrl+C">复制区域</button>
        <button disabled={!region} aria-pressed={tool==='paste'} onClick={()=>choose('paste')} title="Ctrl+V">粘贴区域{region?' · '+region.length:''}</button>
        <button disabled={!selectedEntity || canvasSelections.length!==1} onClick={()=>attempt(copyProps)} title="Ctrl+Shift+C">复制属性</button>
        <button disabled={!properties||!canvasSelections.length} onClick={()=>attempt(pasteProps)}
          title="Ctrl+Shift+V · 同类型、同版本、同 Slot 的批量可编辑字段">粘贴属性</button>
        <span>{instructions[tool]}</span>
      </div>
    </fieldset>
    <div role="status" className={error?'paint-error':'paint-result'}>{message}</div>
  </section>;
  const capturing=visible && (!!draft || tool!=='select');
  return {toggle,panel,visible,capturing,props:{paintDetails,onPaint:capturing && !pendingMutationPlan ? onPaint : undefined}};
}
