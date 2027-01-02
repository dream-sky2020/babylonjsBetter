import { mapCells } from './mapCells';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { IEntityContainer } from '@/core/entity';
import type { DungeonMapSelection as Slot } from '@/core/ui/DungeonMapCanvas';
import type { Grid } from '@/core/ui/dungeonViewport';
import type { View, ViewportControls } from '@/core/ui/useDungeonViewport';
import { dungeonMapSpaceMetrics } from '@/core/ui/dungeon-map-space-geometry';
import { componentRegistry, entityTypeRegistry } from '@/tools/entity-container-editor';
import { ENTITY_TYPE_COLORS, selectionObjectId, selectionObjectLabel, type DungeonMapCanvasLabViewModel } from './DungeonMapCanvasLabActivity';
import { buildMarks, categories, categoryKeys, defaultOpacity, drawDetails, includeEntity, presets,
  slotPosition, spaces, spaceKeys, type Category, type Preset, type Space } from './dungeonObservation';
import './dungeon-observation.css';

const entityLabel = (type: string) => entityTypeRegistry.get(type)?.label ?? type;
const componentLabel = (type: string) => componentRegistry.get(type)?.label ?? type;
const toggle = <T,>(list: T[], item: T) => list.includes(item) ? list.filter(x => x !== item) : [...list, item];
const same = (a: Slot, b: Slot) => selectionObjectId(a) === selectionObjectId(b);

export function useMapObservation(model: DungeonMapCanvasLabViewModel, controls: ViewportControls) {
  const { map, activePresetKey, entityViewMode, cellSize, edgeThicknessRatio, sharedEdgeThicknessRatio,
    canvasSelections, canvasSelection, selectedEntity, selectedContainerData, pendingMutationPlan } = model;
  const active = entityViewMode === 'overview';
  const [preset, setPreset] = useState<Preset>('all');
  const [opacity, setOpacity] = useState(defaultOpacity);
  const [locked, setLocked] = useState<Space[]>([]);
  const [hidden, setHidden] = useState<Category[]>([]);
  const [solo, setSolo] = useState<Space>();
  const [layers, setLayers] = useState(false);
  const [miniMode, setMiniMode] = useState<'auto' | 'on' | 'off'>('auto');
  const mini = miniMode !== 'off';
  const miniPanel = useRef<HTMLElement>(null);
  const miniButton = useRef<HTMLButtonElement>(null);
  const [isolated, setIsolated] = useState<Slot>();
  const [inspect, setInspect] = useState(0);
  const surface = useRef<HTMLDivElement>(null);
  const miniCanvas = useRef<HTMLCanvasElement>(null);
  const miniRect = useRef<HTMLDivElement>(null);
  const miniDot = useRef<HTMLDivElement>(null);
  const geometry = useRef<Grid | undefined>(undefined);
  const { cell, edgeThickness: thickness, pitch } = dungeonMapSpaceMetrics(cellSize, edgeThicknessRatio, sharedEdgeThicknessRatio);
  const coverage = useMemo(() => mapCells(model.mapDocument), [model.mapDocument]);
  const index = useMemo(() => buildMarks(map), [map]);
  const spaceOpacity = useMemo(() => solo ? {tile:0, edge:0, shared:0, point:0, [solo]:1} : opacity, [solo, opacity]);
  const filterContainer = useMemo(() => {
    if (!hidden.length && preset === 'all') return undefined;
    return (data: IEntityContainer) => {
      const entities = data.entities.filter(entity => includeEntity(entity, preset, hidden));
      return entities.length ? { entities } : undefined;
    };
  }, [hidden,preset]);
  const lockedSelection = active && !pendingMutationPlan && canvasSelections.some(item => item.mode !== 'map' && locked.includes(item.mode));
  const applyPreset = (value: Preset) => {
    setPreset(value); setSolo(undefined); setHidden([]); setOpacity(defaultOpacity);
    model.setShowGrid(value !== 'entities');
  };
  const closeIsolation = () => {
    if (isolated) controls.isolate?.(null);
    setIsolated(undefined);
  };
  useEffect(() => {
    setIsolated(undefined); setLayers(false);
  }, [activePresetKey, active]);
  useLayoutEffect(() => {
    if (!isolated) return;
    if (!canvasSelection || !same(canvasSelection, isolated) || canvasSelections.length !== 1) {
      closeIsolation();
      return;
    }
    const size = surface.current?.getBoundingClientRect();
    controls.isolate?.(Math.min(size?.width ?? 640, size?.height ?? 480) * .55 / pitch);
  }, [isolated, pitch, controls, canvasSelection, canvasSelections.length]);
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (layers) setLayers(false);
      else if (isolated) closeIsolation();
      else return;
      event.preventDefault();
    };
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest('.observation-menu,.layer-toggle')) setLayers(false);
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('pointerdown', outside, true);
    };
  }, [layers,isolated,controls]);

  const locate = () => {
    closeIsolation(); setLayers(false);
    requestAnimationFrame(() => controls.navigate('locate'));
  };
  const openInspector = (field?: string) => {
    if (model.collapsedPanelIds.has('entity-component')) model.toggleCollapsedId(model.setCollapsedPanelIds,'entity-component');
    setInspect(n => n + 1);
    requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLDetailsElement>('#map-inspector-object');
      if (!panel) return;
      panel.open = true;
      const element = field ? panel.querySelector<HTMLElement>(field) : panel;
      element?.scrollIntoView({ block:'nearest' });
      if (field) element?.focus({ preventScroll:true });
    });
  };
  function canPick(item: Slot) {
    if (isolated && !same(item, isolated)) return false;
    if ((item.mode === 'point' && !item.sharedPointId) || (item.mode === 'shared' && !item.sharedEdgeId)) return false;
    if (item.mode === 'map') return true;
    return !!spaceOpacity[item.mode] && !locked.includes(item.mode);
  }
  function onIsolate(item: Slot) {
    if (pendingMutationPlan || item.mode === 'map') return;
    model.handleCanvasSelectionsChange([item]);
    setIsolated(item);
  }

  const worldWidth = map.width * pitch + pitch - cell, worldHeight = map.height * pitch + pitch - cell;
  const miniWidth = Math.round(166 * worldWidth / Math.max(worldWidth,worldHeight));
  const miniHeight = Math.round(166 * worldHeight / Math.max(worldWidth,worldHeight));
  useLayoutEffect(() => {
    const canvas = miniCanvas.current;
    if (!canvas || !active || !mini) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const grid = { originX:pitch-cell, originY:pitch-cell, pitch, cols:map.width, rows:map.height };
    const sx = canvas.width/worldWidth, sy = canvas.height/worldHeight;
    ctx.fillStyle = '#223a37'; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle = '#36524e';
    if (pitch*sx >= 7) {
      ctx.beginPath();
      for (let i=1; i<map.width; i++) { const x=(i*pitch+(pitch-cell)/2)*sx;ctx.moveTo(x,0);ctx.lineTo(x,canvas.height); }
      for (let j=1; j<map.height; j++) { const y=(j*pitch+(pitch-cell)/2)*sy;ctx.moveTo(0,y);ctx.lineTo(canvas.width,y); }
      ctx.stroke();
    }
    for (const {slot,entities} of index.marks) {
      if (slot.mode === 'map' || !spaceOpacity[slot.mode]) continue;
      const entity = entities.find(item => includeEntity(item,preset,hidden));
      if (!entity) continue;
      const point = slotPosition(slot,grid,cell,thickness);
      const vertical = slot.direction === 'east' || slot.direction === 'west';
      const w = Math.max(3, (vertical || slot.mode === 'point' ? 4 : cell) * sx);
      const h = Math.max(3, (!vertical && slot.mode !== 'tile' ? 4 : cell) * sy);
      ctx.fillStyle = ENTITY_TYPE_COLORS[entity.entityType] ?? '#b7d5ff';
      ctx.fillRect(point.x*sx-w/2,point.y*sy-h/2,w,h);
    }
  }, [active, mini, index, map, pitch, cell, thickness, preset, hidden, spaceOpacity, worldWidth, worldHeight, isolated]);

  const paintDetails = (ctx: CanvasRenderingContext2D, view: View, grid: Grid) => {
    geometry.current = grid;
    const { scale, width, height } = view;
    const pos = canvasSelection && slotPosition(canvasSelection,grid,cell,thickness);
    if (coverage && spaceOpacity.tile) for (const entry of coverage.entries) {
      const selected = selectedEntity?.id === entry.id;
      if (!selected && preset !== 'collision' && preset !== 'all') continue;
      const x = grid.originX + entry.x * grid.pitch, y = grid.originY + entry.y * grid.pitch;
      if (Math.abs(x-view.x)>width/(2*scale)+cell || Math.abs(y-view.y)>height/(2*scale)+cell) continue;
      ctx.save();
      ctx.globalAlpha = spaceOpacity.tile;
      ctx.strokeStyle = selected ? '#5bf3da' : entry.trigger ? '#54cbe8' : '#ff9c76';
      ctx.fillStyle = ctx.strokeStyle + (selected ? '55' : '32');
      ctx.lineWidth = (selected ? 2 : 1) / scale;
      ctx.beginPath();
      for (const [u,v] of entry.outline) ctx.lineTo(x+u*cell,y+v*cell);
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    drawDetails(ctx,view,grid,{cell,thickness,preset,hidden,opacity:spaceOpacity,isolated,index,
      colors:ENTITY_TYPE_COLORS,entityLabel});
    if (miniPanel.current && miniRect.current && miniDot.current) {
      // An overview already shows the whole dungeon. Keep the lower corner editable.
      const collapsed = miniMode === 'auto' && view.fit;
      miniPanel.current.hidden = collapsed;
      miniButton.current?.setAttribute('aria-pressed', String(!collapsed));
      const x0 = grid.originX - pitch + cell, y0 = grid.originY - pitch + cell;
      const fraction = (n: number) => (n * 100) + '%';
      const rect = miniRect.current.style;
      rect.width = fraction(width/scale/worldWidth); rect.height = fraction(height/scale/worldHeight);
      rect.left = fraction((view.x-x0-width/scale/2)/worldWidth);
      rect.top = fraction((view.y-y0-height/scale/2)/worldHeight);
      miniDot.current.hidden = !pos || canvasSelection?.mode === 'map';
      if (pos) {
        miniDot.current.style.left = fraction((pos.x-x0)/worldWidth);
        miniDot.current.style.top = fraction((pos.y-y0)/worldHeight);
      }
    }
  };
  const miniJump = (event: React.PointerEvent<HTMLDivElement>) => {
    const grid = geometry.current;
    if (!grid) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const unit = (n: number) => Math.max(0, Math.min(1,n));
    controls.jump?.(grid.originX-pitch+cell + unit((event.clientX-rect.left)/rect.width)*worldWidth,
      grid.originY-pitch+cell + unit((event.clientY-rect.top)/rect.height)*worldHeight);
  };

  const toolbar = active && <div className="observation-switches">
    <select aria-label="观察预设" value={preset} onChange={e => applyPreset(e.target.value as Preset)}>
      {Object.entries(presets).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    <button className="layer-toggle" aria-expanded={layers} onClick={() => setLayers(!layers)}>图层 ▾</button>
    <button ref={miniButton} aria-pressed={mini} title="自动在放大后显示，点击可固定显示或隐藏"
      onClick={() => setMiniMode(!mini || miniPanel.current?.hidden ? 'on' : 'off')}>小地图</button>
  </div>;
  const menu = layers && <div className="observation-menu" aria-label="图层管理">
    <header>空间图层<button onClick={() => { applyPreset('all'); setLocked([]); model.setShowCoordinates(false); }}>重置</button></header>
    {spaceKeys.map(key => <div key={key} className="layer-row">
      <label><input type="checkbox" checked={!!spaceOpacity[key]} onChange={e => {
        setSolo(undefined); setOpacity({...opacity,[key]:e.target.checked ? 1 : 0});
      }} />{spaces[key]}</label>
      <input type="range" aria-label={spaces[key]+'透明度'} value={opacity[key]*100} onChange={e => {
        setSolo(undefined);setOpacity({...opacity,[key]:Number(e.target.value)/100});
      }} />
      <button title="锁定此层的拾取及属性编辑" aria-pressed={locked.includes(key)} onClick={() => setLocked(toggle(locked,key))}>{locked.includes(key) ? '已锁' : '锁定'}</button>
      <button aria-pressed={solo===key} onClick={() => setSolo(solo===key ? undefined : key)}>独显</button>
    </div>)}
    <header>实体类型</header>
    <div className="layer-checks">{categoryKeys.map(key => <label key={key}><input type="checkbox" checked={!hidden.includes(key)}
      onChange={() => setHidden(toggle(hidden,key))} />{categories[key]}</label>)}</div>
    <header>辅助显示</header>
    <div className="layer-checks">
      <label><input type="checkbox" checked={model.showGrid} onChange={e=>model.setShowGrid(e.target.checked)} />网格</label>
      <label><input type="checkbox" checked={model.showCoordinates} onChange={e=>model.setShowCoordinates(e.target.checked)} />坐标</label>
    </div>
    <small>锁定后禁止在概览中拾取或编辑该层的对象。</small>
  </div>;

  const minimap = mini && <aside ref={miniPanel} className="dungeon-mini" aria-label="地牢导航">
    <header>{map.width} × {map.height}<button title="收起小地图" onClick={() => setMiniMode('off')}>−</button></header>
    <div className="mini-plane" style={{width:Math.max(20,miniWidth),height:Math.max(20,miniHeight)}}
      title="点击或拖动定位" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); miniJump(e); }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) miniJump(e); }}>
      <canvas ref={miniCanvas} width={Math.max(20,miniWidth)*2} height={Math.max(20,miniHeight)*2} />
      <div className="mini-rect" ref={miniRect} /><i ref={miniDot} />
    </div>
  </aside>;
  const entries = selectedContainerData?.entities ?? [];
  const overlays = active && <>
    {!isolated && minimap}
    {preset !== 'all' && !isolated && <div className="observation-note">
      {({ structure:'仅显示空间结构', entities:'仅显示非结构实体', collision:'橙色轮廓 · 已启用的碰撞配置',
        interaction:'交互事件与接触响应', portal:'入口与出口 · 放大查看目标', issues:'停用项与缺失出口配置 · 校验问题 '+model.validationIssues.length })[preset]}
    </div>}
    {isolated && <section className="isolation-panel">
      <header>{selectionObjectLabel(isolated)}<button onClick={closeIsolation}>退出隔离 · Esc</button></header>
      {entries.map(entity => <button className="isolation-row" key={entity.id} aria-pressed={selectedEntity?.id===entity.id}
        onClick={() => { model.selectEntity(entity.id); openInspector('.entity-primary-fields input'); }}>
        <strong>{entity.name || entityLabel(entity.entityType)}</strong>
        <small>{entity.components.map(c => componentLabel(c.type)).join(' · ') || '暂无组件'}</small>
      </button>)}
      <button disabled={lockedSelection} onClick={() => openInspector('.entity-add-row select')}>＋ 添加实体</button>
    </section>}
    {menu}
  </>;
  function selectCovered(slot: Slot) {
    if (slot.mode !== 'tile' || !coverage || !canPick(slot) || !spaceOpacity.tile || isolated) return false;
    const entry = coverage.entries.find(e => e.x === slot.x && e.y === slot.y && e.id === selectedEntity?.id)
      ?? coverage.entries.find(e => e.x === slot.x && e.y === slot.y);
    if (!entry || !['all','collision'].includes(preset)) return false;
    model.selectEntityAt(entry.id,{mode:'tile', ...entry.source});
    return true;
  }
  return { selectCovered, toolbar, overlays, surface, locate, inspect, lockedSelection, unlock: () => setLocked(locked.filter(key => !canvasSelections.some(item => item.mode === key))), openInspector, closeIsolation, isolated,
    props:{spaceOpacity,filterContainer,canPick,paintDetails,onIsolate} };
}
