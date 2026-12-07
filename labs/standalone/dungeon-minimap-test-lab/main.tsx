import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { DungeonMinimapModel } from '@/core/dungeon-minimap/dungeonMinimap';
import {
  DUNGEON_MINIMAP_OFFSET_LIMIT, isDungeonMinimapOffset, type DungeonMinimapPosition,
} from '@/core/dungeon-minimap/dungeonMinimapPlacement';
import DungeonMinimap, { ui as minimapDefinition } from '@/core/ui/prefabs/地图/DungeonMinimap.ui';
import type { UiRenderRuntime, UiResolvedNode } from '@/core/ui-document/uiDocument.types';
import { MinimapSelectionPanel } from './MinimapSelectionPanel';
import { MinimapTileGallery } from './MinimapTileGallery';
import { regionBetween, replaceMinimapRegion, type BoardRegion } from './minimapSelection';
import { MINIMAP_EXAMPLE_SIZE } from './minimapTileExamples';
import { paintDungeonMinimapBoard, type BoardCell } from './paintDungeonMinimapBoard';
import './style.css';

const columns = 16;
const rows = 16;
const cellIndices = Array.from({ length: columns * rows }, (_, index) => index);
const previewProps = { ...minimapDefinition.createDefaultProps(), imageOnly: true };
const previewRuntime: UiRenderRuntime = {
  mode: 'preview', assets: { getImage: () => undefined },
  resolveBinding: (_path, fallback) => fallback, requestRender() {},
};
type BoardPointer = PointerEvent<HTMLDivElement>;
type Stroke = { pointerId: number; cell: BoardCell | null; block: boolean };
type SelectionDrag = { pointerId: number; anchor: BoardCell };

function cellAtPointer(event: BoardPointer, clamp = false): BoardCell | null {
  const rect = event.currentTarget.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const x = Math.floor((event.clientX - rect.left) / rect.width * columns);
  const y = Math.floor((event.clientY - rect.top) / rect.height * rows);
  if (clamp) return { x: Math.max(0, Math.min(columns - 1, x)), y: Math.max(0, Math.min(rows - 1, y)) };
  return x >= 0 && x < columns && y >= 0 && y < rows ? { x, y } : null;
}

function MinimapPreview({ blocked, position }: { blocked: ReadonlySet<number>; position: DungeonMinimapPosition }) {
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(1);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const measure = () => setSize(Math.max(1, element.clientWidth));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  const previewSize = Math.max(1, Math.floor(size * 0.8));
  const model: DungeonMinimapModel = { width: columns, height: rows, blockedTiles: [...blocked] };
  const node: UiResolvedNode = {
    id: 'minimap', type: minimapDefinition.type, definitionVersion: minimapDefinition.version,
    name: minimapDefinition.label, parentId: null, childIds: [], visible: true, locked: false, opacity: 1,
    layout: { mode: 'absolute', x: size - previewSize, y: 0, width: previewSize, height: previewSize, zIndex: 0 },
    props: { ...previewProps, ...position, model: JSON.stringify(model) },
  };
  return <div className="preview surface" ref={frame}>
    <div className="preview-anchor" style={{ width: previewSize, height: previewSize }}>
      <DungeonMinimap node={node} runtime={{ ...previewRuntime, canvasSize: { width: size, height: size } }} />
    </div>
    {blocked.size === 0 && <p className="empty-preview">暂无障碍</p>}
  </div>;
}

function DungeonMinimapTestLab() {
  const [blocked, setBlocked] = useState<ReadonlySet<number>>(() => new Set());
  const [position, setPosition] = useState<DungeonMinimapPosition>({ centered: true, offsetX: 0, offsetY: 0 });
  const [debug, setDebug] = useState(false);
  const [selection, setSelection] = useState<BoardRegion | null>(null);
  const stroke = useRef<Stroke | null>(null);
  const selectionDrag = useRef<SelectionDrag | null>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const loadExample = useCallback((tiles: number[]) => {
    const left = Math.floor((columns - MINIMAP_EXAMPLE_SIZE) / 2);
    const top = Math.floor((rows - MINIMAP_EXAMPLE_SIZE) / 2);
    setBlocked(new Set(tiles.map(tile =>
      (top + Math.floor(tile / MINIMAP_EXAMPLE_SIZE)) * columns + left + tile % MINIMAP_EXAMPLE_SIZE)));
    setSelection(null);
    workspace.current?.scrollIntoView({ block: 'start' });
  }, []);

  const stopStroke = (event: BoardPointer) => {
    if (stroke.current?.pointerId === event.pointerId) stroke.current = null;
  };
  const paint = (event: BoardPointer) => {
    const prior = stroke.current;
    if (prior && prior.pointerId !== event.pointerId) return;
    const pressed = event.buttons & 3;
    if (!pressed) { stopStroke(event); return; }

    const block = (pressed & 2) === 0;
    const cell = cellAtPointer(event);
    stroke.current = { pointerId: event.pointerId, cell, block };
    if (!cell) return;
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.setPointerCapture(event.pointerId);
    const previous = prior?.block === block ? prior.cell : null;
    if (previous?.x === cell.x && previous.y === cell.y) return;
    setBlocked(current => paintDungeonMinimapBoard(current, columns, previous ?? cell, cell, block));
  };
  const extendSelection = (event: BoardPointer) => {
    const drag = selectionDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const cell = cellAtPointer(event, true);
    if (cell) setSelection(regionBetween(drag.anchor, cell));
  };
  const finishPointer = (event: BoardPointer) => {
    stopStroke(event);
    if (selectionDrag.current?.pointerId === event.pointerId) selectionDrag.current = null;
  };
  const startPointer = (event: BoardPointer) => {
    if (!debug) {
      if (event.button === 0 || event.button === 2) { event.preventDefault(); paint(event); }
      return;
    }
    if (event.button !== 0 || selectionDrag.current) return;
    const anchor = cellAtPointer(event);
    if (!anchor) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    selectionDrag.current = { anchor, pointerId: event.pointerId };
    setSelection(regionBetween(anchor, anchor));
  };

  return <main>
    <header>
      <div>
        <nav className="lab-links" aria-label="页面导航">
          <a className="home" href="../../../index.html">返回工具入口</a>
          <a className="home" href="#minimap-tile-gallery">图块图鉴</a>
        </nav>
        <h1>地牢小地图测试 Lab</h1>
      </div>
      <fieldset className="position-controls">
        <legend>小地图位置</legend>
        <label>
          <input type="checkbox" checked={position.centered} onChange={event => {
            const centered = event.currentTarget.checked;
            setPosition(current => ({ ...current, centered }));
          }} />
          居中显示
        </label>
        {(['offsetX', 'offsetY'] as const).map(axis => <label key={axis}>
          {axis === 'offsetX' ? '横向偏移（px）' : '纵向偏移（px）'}
          <input type="number" defaultValue={0} step={1} min={-DUNGEON_MINIMAP_OFFSET_LIMIT} max={DUNGEON_MINIMAP_OFFSET_LIMIT}
            onChange={event => {
              const value = event.currentTarget.valueAsNumber;
              if (isDungeonMinimapOffset(value)) setPosition(current => ({ ...current, [axis]: value }));
            }}
            onBlur={event => { event.currentTarget.value = String(position[axis]); }} />
        </label>)}
      </fieldset>
    </header>
    <div className="workspace" ref={workspace}>
      <section aria-labelledby="preview-heading">
        <div className="section-heading"><h2 id="preview-heading">地牢小地图</h2></div>
        <MinimapPreview blocked={blocked} position={position} />
        <output aria-live="polite">{columns} × {rows} 格 · {blocked.size} 格障碍</output>
      </section>
      <section aria-labelledby="board-heading">
        <div className="section-heading">
          <h2 id="board-heading">障碍棋盘</h2>
          <div className="board-controls">
            <label><input type="checkbox" checked={debug} onChange={event => {
              stroke.current = null;
              selectionDrag.current = null;
              setSelection(null);
              setDebug(event.currentTarget.checked);
            }} /> Debug 模式</label>
            <button type="button" disabled={blocked.size === 0} onClick={() => setBlocked(new Set())}>清空棋盘</button>
          </div>
        </div>
        <div className="board surface" role="img" aria-label="障碍棋盘" aria-describedby="board-help" data-debug={debug}
          style={{ '--columns': columns, '--rows': rows } as CSSProperties}
          onPointerDown={startPointer}
          onPointerEnter={debug ? undefined : paint} onPointerMove={debug ? extendSelection : paint}
          onPointerUp={event => { if (debug) extendSelection(event); finishPointer(event); }}
          onPointerCancel={finishPointer} onLostPointerCapture={finishPointer}
          onContextMenu={event => event.preventDefault()}>
          {cellIndices.map(index => <span key={index} className={(Math.floor(index / columns) + index % columns) % 2 ? 'cell alternate' : 'cell'}
            data-blocked={blocked.has(index)} />)}
          {debug && selection && <span className="board-selection" aria-hidden="true" style={{
            left: `${selection.x / columns * 100}%`, top: `${selection.y / rows * 100}%`,
            width: `${selection.width / columns * 100}%`, height: `${selection.height / rows * 100}%`,
          }} />}
        </div>
        {debug ? <>
          <p id="board-help"><strong>左键拖动框选</strong> · 单击选择一格</p>
          <MinimapSelectionPanel blocked={blocked} columns={columns} rows={rows} selection={selection}
            onImport={(region, blockedTiles) => {
              selectionDrag.current = null;
              setBlocked(current => replaceMinimapRegion(current, columns, region, blockedTiles));
              setSelection(region);
            }} />
        </> : <p id="board-help"><strong>左键涂障碍</strong> · <strong>右键擦除</strong> · 均可按住拖动</p>}
      </section>
    </div>
    <MinimapTileGallery onLoadExample={loadExample} />
  </main>;
}

const root = document.querySelector('#root');
if (!root) throw new Error('缺少 Lab 根节点 #root。');
createRoot(root).render(<DungeonMinimapTestLab />);
