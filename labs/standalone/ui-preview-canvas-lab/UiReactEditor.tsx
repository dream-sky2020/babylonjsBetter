import {edges, label, resizeFrame, type Size} from '../shared/playerFrame';
import '../shared/playerFrame.css';
import {backgroundStyle,type CanvasBackground} from './CanvasBackground';
import type {UiItemScope} from '@/core/ui-document';
import { Anchors, Measure, Guides } from './CanvasTools';
import { bounds, magnet, reorder, center, type Guide } from './precision';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  getUiLayoutParentRect,
  getUiSafeAreaRect,
  listUiNodesInPaintOrder,
  resolveUiNode,
  setUiNodeWorldRect,
  type UiDocument,
  type UiDocumentStore,
  type UiResolvedNode,
} from '@/core/ui-document';
import type { UiDefinitionRegistry } from '@/core/ui-document/uiDefinition.registry';
import { UiDocumentView } from '@/core/ui-document/UiDocumentView';
import { resolveUiPresentation, type UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';
import { managedByParent } from '@/core/ui-document/uiAutoLayout';
import { intersects, resizeVisual, visualMatrix } from '@/core/ui-document/uiVisualTransform';
import { CanvasOverlay } from './CanvasOverlay';
import './ui-react-editor.css';

type Rect = { x: number; y: number; width: number; height: number };
type Handle = 'nw' | 'ne' | 'sw' | 'se';
type Interaction =
  | { mode: 'sort'; id: string; target?: string; after?: boolean }
  | { mode: 'pan'; x: number; y: number; panX: number; panY: number }
  | { mode: 'move'; pointer: { x: number; y: number }; starts: Map<string, Rect> }
  | { mode: 'resize'; id: string; handle: Handle; pointer: { x: number; y: number }; rect: Rect }
  | { mode: 'box'; start: { x: number; y: number }; current: { x: number; y: number }; toggle: boolean };
type Viewport = { zoom: number; panX: number; panY: number };
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** One mounted React document, with a DOM editing layer. Preview only releases event interception. */
export function UiReactEditor({
  background,
  itemScopes,
  hidden,
  smart,
  anchors,
  store,
  document: source,
  adjusting=false, onFrameChange, onFrameReset,
  registry,
  selectedIds,
  editMode,
  previewSession=false,
  showGrid,
  showReferenceFrame = true,
  snapToGrid,
  viewport: camera,
  runtimePreview,
  runtimeContext,
  onViewportChange,
  onSelectionChange,
  onChanged,
  onAction,
  onAddMenu,
}: {
  background:CanvasBackground;
  itemScopes?:ReadonlyMap<string,UiItemScope>;
  hidden: Set<string>;
  smart: string[];
  anchors: boolean;
  store: UiDocumentStore;
  document: UiDocument;
  adjusting?: boolean;
  onFrameChange?(size: Size): void;
  onFrameReset?(): void;
  registry: UiDefinitionRegistry;
  selectedIds: string[];
  editMode: boolean;
  previewSession?:boolean;
  showGrid: boolean;
  showReferenceFrame?: boolean;
  snapToGrid: boolean;
  viewport: Viewport;
  runtimeContext?: Record<string, unknown>;
  runtimePreview?: { width: number; height: number; displayMode: UiDisplayMode };
  onViewportChange(viewport: Viewport): void;
  onSelectionChange(ids: string[], mode?: 'replace' | 'toggle'): void;
  onChanged(): void;
  onAction(action: string,value?:string,item?:UiItemScope): void;
  onAddMenu?(clientX: number, clientY: number, parentId: string | null, point: { x: number; y: number }): void;
}) {
  const frameDrag = useRef<{id:number; edge:string; x:number; y:number; start:Size; zoom:number} | null>(null);
  const [draft,setDraft] = useState<ReturnType<typeof resizeFrame> | null>(null);
  const document = draft ? {...source,canvas:{...source.canvas,...draft.size}} :
    runtimePreview?.displayMode==='viewport'?{...source,canvas:{...source.canvas,width:runtimePreview.width,height:runtimePreview.height}}:source;
  const viewport = draft ? {...camera,panX:camera.panX+draft.x*camera.zoom,panY:camera.panY+draft.y*camera.zoom} : camera;
  function cancelFrame() {
    frameDrag.current=null;
    setDraft(null);
  }
  function frameAt(event: PointerEvent) {
    const d=frameDrag.current;
    if(!d || d.id!==event.pointerId)return;
    return resizeFrame(d.start,d.edge,(event.clientX-d.x)/d.zoom,(event.clientY-d.y)/d.zoom,event.altKey,event.shiftKey);
  }
  useEffect(()=>{
    if(!adjusting){cancelFrame();return;}
    const key=(e:KeyboardEvent)=>{
      if(!frameDrag.current)return;
      if(e.key==='Escape')cancelFrame();
      if(e.key!=='Shift' && e.key!=='Alt'){
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancelFrame);
    return ()=>{
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancelFrame);
    };
  },[adjusting]);
  const root = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction | null>(null);
  const space = useRef(false);
  const suppressPanClick = useRef(false);
  const handledWheel = useRef<WheelEvent | null>(null);
  const [box, setBox] = useState<Rect | null>(null);

  const [guides, show] = useState<Guide[]>([]);
  const [alt, measure] = useState(false),
    [hover, over] = useState('');
  const single = selectedIds.length === 1 && !hidden.has(selectedIds[0]) ? document.nodes[selectedIds[0]] : undefined;
  const effectiveDocument = runtimeContext
    ? { ...document, previewContext: { ...document.previewContext, ...runtimeContext } }
    : document;
  const frame = runtimePreview ?? document.canvas;
  const presentation =
    runtimePreview &&
    resolveUiPresentation(effectiveDocument, runtimePreview, { displayMode: runtimePreview.displayMode });
  const editZoom=viewport.zoom*(presentation?.scale??1);
  const safe = getUiSafeAreaRect(document);
  const finish = (cancel = false) => {
    const current = interaction.current;
    interaction.current = null;
    if (!current) return;
    show([]);
    if (current.mode === 'sort' && !cancel && current.target && document.nodes[current.id] && document.nodes[current.target])
      store.mutate('调整排列顺序', (d) => reorder(d, d.nodes[current.id], current.target!, !!current.after));
    if (current.mode === 'move' || current.mode === 'resize') {
      if (cancel) store.rollbackTransaction();
      else store.commitTransaction();
      onChanged();
    }
    if (current.mode === 'box' && !cancel) {
      const left = Math.min(current.start.x, current.current.x);
      const top = Math.min(current.start.y, current.current.y);
      const right = Math.max(current.start.x, current.current.x);
      const bottom = Math.max(current.start.y, current.current.y);
      const ids = listUiNodesInPaintOrder(store.getDocument())
        .filter(
          (node) =>
            node.visible &&
            !hidden.has(node.id) &&
            !node.locked &&
            node.type !== 'group' &&
            intersects(document, node.id, node.layout, left, top, right, bottom),
        )
        .map((node) => node.id);
      onSelectionChange(ids, current.toggle ? 'toggle' : 'replace');
    }
    setBox(null);
  };
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement ||
        (event.target instanceof HTMLElement && event.target.isContentEditable) ||
        window.document.querySelector('dialog[open]')
      )
        return;
      if (event.target instanceof HTMLElement && event.target.closest('[data-ui-control]')) return;
      if (event.key === 'Alt' && !previewSession) {
        event.preventDefault();
        measure(true);
        if (event.ctrlKey) over('canvas');
      }
      if (event.key === 'Control' && event.altKey) over('canvas');
      if (event.key === 'Escape') {
        show([]);
        measure(false);
      }
      if (event.code === 'Space') {
        space.current = true;
        if (root.current?.contains(window.document.activeElement)) event.preventDefault();
      }
      if (event.key === 'Escape' && interaction.current) {
        interaction.current = null;
        if (store.inTransaction) store.rollbackTransaction();
        setBox(null);
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.key === 'Control') over('');
      if (event.key === 'Alt' && !window.document.querySelector('input[name=gap]')) measure(false);
      if (event.code === 'Space') space.current = false;
    };
    const blur = () => {
      show([]);
      measure(false);
      space.current = false;
      interaction.current = null;
      if (store.inTransaction) store.rollbackTransaction();
      setBox(null);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      if (store.inTransaction) store.rollbackTransaction();
    };
  }, [store,previewSession]);
  useEffect(() => {
    // React delegates passive wheel listeners. Cancel browser scrolling only after
    // component handlers have bubbled and the workspace has accepted the gesture.
    const preventScroll = (event: WheelEvent) => {
      if (handledWheel.current !== event) return;
      handledWheel.current = null;
      event.preventDefault();
    };
    window.document.addEventListener('wheel', preventScroll, { passive: false });
    return () => window.document.removeEventListener('wheel', preventScroll);
  }, []);
  const point = (event: {clientX:number;clientY:number}) => {
    const rect = plane.current!.getBoundingClientRect();
    return { x: ((event.clientX - rect.left)/viewport.zoom-(presentation?.left??0))/(presentation?.scale??1), y: ((event.clientY - rect.top)/viewport.zoom-(presentation?.top??0))/(presentation?.scale??1) };
  };
  const capture = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus({ preventScroll: true });
  };
  const gridPitch = document.canvas.gridSize * viewport.zoom;
  const gridOrigin = `calc(50% + ${viewport.panX - (document.canvas.width * viewport.zoom) / 2 + gridPitch / 2}px) calc(50% + ${viewport.panY - (document.canvas.height * viewport.zoom) / 2 + gridPitch / 2}px)`;
  return (
    <div
      ref={root}
      className={`ui-react-workspace${editMode ? ' is-editing' : ''}`}
      tabIndex={0}
      aria-label="React UI 布局工作区"
      style={{
        backgroundImage:
          editMode && showGrid
            ? `linear-gradient(to right, #7dd3fc16 1px, transparent 1px), linear-gradient(to bottom, #7dd3fc16 1px, transparent 1px), linear-gradient(${document.canvas.backgroundTop}, ${document.canvas.backgroundBottom})`
            : `linear-gradient(${document.canvas.backgroundTop}, ${document.canvas.backgroundBottom})`,
        backgroundSize:
          editMode && showGrid
            ? `${gridPitch}px ${gridPitch}px, ${gridPitch}px ${gridPitch}px, 100% 100%`
            : '100% 100%',
        backgroundPosition: editMode && showGrid ? `${gridOrigin}, ${gridOrigin}, 0 0` : undefined,
      }}
      onClickCapture={(event) => {
        if ((event.target as Element).closest('[data-canvas-tool]')) return;
        if (editMode || suppressPanClick.current) {
          event.preventDefault();
          event.stopPropagation();
        }
        suppressPanClick.current = false;
      }}
      onDoubleClickCapture={(event) => {
        if(adjusting && (event.target as Element).closest('[data-frame-edge]'))onFrameReset?.();
        if (editMode) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onContextMenuCapture={(event) => {
        if(adjusting){event.preventDefault();return;}
        if (!editMode || !onAddMenu) return;
        event.preventDefault();
        event.stopPropagation();
        const parentId =
          event.target instanceof Element
            ? (event.target.closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode ?? null)
            : null;
        onAddMenu(event.clientX,event.clientY,parentId,point(event));
      }}
      onWheel={(event) => {
        if(frameDrag.current)return;
        if ((event.target as Element).closest('[data-canvas-tool]')) return;
        if (event.defaultPrevented || event.deltaY === 0) return;
        if (!editMode && event.target instanceof Element && event.target.closest('[data-ui-viewport^="scroll"]'))
          return;
        handledWheel.current = event.nativeEvent;
        const zoom = clamp(viewport.zoom * (event.deltaY < 0 ? 1.1 : 0.9), 0.1, 3);
        const rect = plane.current!.getBoundingClientRect();
        const relativeX = event.clientX - rect.left - rect.width / 2;
        const relativeY = event.clientY - rect.top - rect.height / 2;
        onViewportChange({
          zoom,
          panX: viewport.panX + relativeX * (1 - zoom / viewport.zoom),
          panY: viewport.panY + relativeY * (1 - zoom / viewport.zoom),
        });
      }}
      onPointerDownCapture={(event) => {
        const element = event.target instanceof Element ? event.target : null;
        if (element?.closest('[data-canvas-tool]')) return;
        if(frameDrag.current)return;
        suppressPanClick.current = false;
        if (
          event.button === 1 ||
          (event.button === 0 && (space.current || (!editMode && !element?.closest('[data-ui-node]'))))
        ) {
          suppressPanClick.current = true;
          interaction.current = {
            mode: 'pan',
            x: event.clientX,
            y: event.clientY,
            panX: viewport.panX,
            panY: viewport.panY,
          };
          capture(event);
          return;
        }
        if (!editMode || event.button !== 0 || interaction.current) return;
        if(adjusting){
          const edge=element?.closest<HTMLElement>('[data-frame-edge]')?.dataset.frameEdge;
          event.preventDefault();
          event.stopPropagation();
          if(edge && element){
            frameDrag.current={id:event.pointerId,edge,x:event.clientX,y:event.clientY,start:source.canvas,zoom:camera.zoom};
            element.setPointerCapture(event.pointerId);
            event.currentTarget.focus({preventScroll:true});
          }
          return;
        }
        const p = point(event);
        const handle = element?.closest<HTMLElement>('[data-ui-resize]');
        if (handle) {
          const id = handle.dataset.uiResize!;
          const node = resolveUiNode(document, id);
          if (!node || node.locked) return;
          store.beginTransaction('调整 React UI 尺寸');
          interaction.current = {
            mode: 'resize',
            id,
            handle: handle.dataset.handle as Handle,
            pointer: p,
            rect: { ...node.layout },
          };
          capture(event);
          return;
        }
        // Actual DOM ancestry is the picking source; component-private elements stay inside their node.
        const id = element?.closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode;
        const node = id ? resolveUiNode(document, id) : undefined;
        const toggle = event.ctrlKey || event.metaKey || event.shiftKey;
        if (!node) {
          if (!toggle) onSelectionChange([]);
          interaction.current = { mode: 'box', start: p, current: p, toggle };
          setBox({ ...p, width: 0, height: 0 });
          capture(event);
          return;
        }
        if (toggle) {
          onSelectionChange([node.id], 'toggle');
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        const ids = selectedIds.includes(node.id) ? selectedIds : [node.id];
        if (!selectedIds.includes(node.id)) onSelectionChange(ids);
        if(previewSession&&itemScopes?.get(node.id)?.listId===node.parentId&&managedByParent(document,node)){
          event.preventDefault();event.stopPropagation();return;
        }
        if (!node.locked && managedByParent(document, node)) {
          interaction.current = { mode: 'sort', id: node.id };
          capture(event);
          return;
        }
        const selected = new Set(ids);
        const movable = ids
          .map((id) => resolveUiNode(document, id))
          .filter((item): item is UiResolvedNode => {
            if (!item || item.locked || managedByParent(document, item)) return false;
            for (let parent = item.parentId; parent; parent = document.nodes[parent]?.parentId ?? null)
              if (selected.has(parent)) return false;
            return true;
          });
        if (!movable.length) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        store.beginTransaction('移动 React UI');
        interaction.current = {
          mode: 'move',
          pointer: p,
          starts: new Map(movable.map((item) => [item.id, { ...item.layout }])),
        };
        capture(event);
      }}
      onPointerMoveCapture={(event) => {
        if(adjusting && !interaction.current){
          const result=frameAt(event);
          if(result)setDraft(result);
          return;
        }
        const current = interaction.current;
        if (!current) {
          if (!editMode || !single || window.document.querySelector('input[name=gap]')) return;
          const element = event.target as HTMLElement;
          if (!element.closest('[data-canvas-tool]')) {
            const id = element.closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode;
            if (event.ctrlKey && event.altKey) over('canvas');
            else if (id) over(id);
            else if (!alt || event.ctrlKey) over(event.ctrlKey ? 'canvas' : '');
          }
          return;
        }
        if (current.mode === 'pan') {
          onViewportChange({
            ...viewport,
            panX: current.panX + event.clientX - current.x,
            panY: current.panY + event.clientY - current.y,
          });
          return;
        }
        const p = point(event);
        if (current.mode === 'box') {
          current.current = p;
          setBox({
            x: Math.min(current.start.x, p.x),
            y: Math.min(current.start.y, p.y),
            width: Math.abs(current.start.x - p.x),
            height: Math.abs(current.start.y - p.y),
          });
          return;
        }
        if (current.mode === 'sort') {
          const n = document.nodes[current.id];
          if(!n?.parentId){finish(true);return}
          const parent = document.nodes[n.parentId];
          const target = parent.childIds
            .filter((id) => id !== n.id && !hidden.has(id) && managedByParent(document, document.nodes[id]))
            .map((id) => resolveUiNode(document, id)!)
            .find((t) => intersects(document, t.id, t.layout, p.x, p.y, p.x, p.y));
          current.target = target?.id;
          if (!target) {
            show([]);
            return;
          }
          const a = parent.props.flow === 'vertical' ? 'y' : 'x',
            b = a === 'x' ? 'y' : 'x',
            r = target.layout;
          current.after = p[a] > center(r, a);
          show([
            {
              axis: a,
              at: r[a] + (current.after ? r[a === 'x' ? 'width' : 'height'] : 0),
              from: r[b],
              to: r[b] + r[b === 'x' ? 'width' : 'height'],
              label: '插入',
            },
          ]);
          return;
        }
        const moving = current.mode === 'resize' ? [current.id] : [...current.starts.keys()];
        if(moving.some(id=>!document.nodes[id])){finish(true);return}
        const main = document.nodes[moving[0]],
          parent = getUiLayoutParentRect(document, main)!;
        const targets = [
          ...Object.values(document.nodes)
            .filter((n) => n.parentId === main.parentId && n.visible && !hidden.has(n.id) && !moving.includes(n.id))
            .map((n) => resolveUiNode(document, n)!.layout),
          parent,
          safe,
          { x: 0, y: 0, width: document.canvas.width, height: document.canvas.height },
        ];
        const padding = document.nodes[main.parentId ?? '']?.props;
        if (padding)
          targets.push({
            x: parent.x + Number(padding.paddingLeft || 0),
            y: parent.y + Number(padding.paddingTop || 0),
            width: parent.width - Number(padding.paddingLeft || 0) - Number(padding.paddingRight || 0),
            height: parent.height - Number(padding.paddingTop || 0) - Number(padding.paddingBottom || 0),
          });
        const enabled = !event.shiftKey && smart.length && moving.every((id) => visualMatrix(document, id).isIdentity);
        const snap = (value: number) =>
          snapToGrid && !event.shiftKey
            ? Math.round(value / document.canvas.gridSize) * document.canvas.gridSize
            : value;
        if (current.mode === 'resize') {
          const rect = current.rect;
          const west = current.handle.includes('w');
          const north = current.handle.includes('n');
          const { x: dx, y: dy } = visualMatrix(document, current.id)
            .inverse()
            .transformPoint({ x: p.x - current.pointer.x, y: p.y - current.pointer.y, w: 0 });
          const left = west ? Math.min(rect.x + rect.width - 8, snap(rect.x + dx)) : rect.x;
          const top = north ? Math.min(rect.y + rect.height - 8, snap(rect.y + dy)) : rect.y;
          const right = west ? rect.x + rect.width : Math.max(left + 8, snap(rect.x + rect.width + dx));
          const bottom = north ? rect.y + rect.height : Math.max(top + 8, snap(rect.y + rect.height + dy));
          const result = magnet(
            { x: left, y: top, width: right - left, height: bottom - top },
            enabled ? targets : [],
            6 / editZoom,
            current.handle,
            smart,
          );
          show(result.guides);
          store.mutate('调整 React UI 尺寸', (draft) => {
            const node = draft.nodes[current.id];
            if (node)
              setUiNodeWorldRect(
                draft,
                node,
                resizeVisual(
                  node,
                  rect,
                  Math.max(8, right - left + (west ? -1 : 1) * result.delta.x),
                  Math.max(8, bottom - top + (north ? -1 : 1) * result.delta.y),
                  west,
                  north,
                ),
              );
          });
          onChanged();
          return;
        }
        let dx = snap(p.x - current.pointer.x),
          dy = snap(p.y - current.pointer.y);
        const rect = bounds([...current.starts.values()]);
        const result = magnet(
          { ...rect, x: rect.x + dx, y: rect.y + dy },
          enabled ? targets : [],
          6 / editZoom,
          '',
          smart,
        );
        show(result.guides);
        dx += result.delta.x;
        dy += result.delta.y;
        store.mutate('移动 React UI', (draft) =>
          current.starts.forEach((start, id) => {
            const node = draft.nodes[id];
            if (node) {
              const d = visualMatrix(draft, node.parentId).inverse().transformPoint({ x: dx, y: dy, w: 0 });
              setUiNodeWorldRect(draft, node, { ...start, x: start.x + d.x, y: start.y + d.y });
            }
          }),
        );
        onChanged();
      }}
      onPointerUpCapture={(event) => {
        const result=frameAt(event);
        if(result){
          cancelFrame();
          if(result.size.width!==source.canvas.width || result.size.height!==source.canvas.height){
            onViewportChange({...camera,panX:camera.panX+result.x*camera.zoom,panY:camera.panY+result.y*camera.zoom});
            onFrameChange?.(result.size);
          }
          return;
        }
        if (!interaction.current) return;
        finish();
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancelCapture={() => {cancelFrame();finish(true);}}
      onLostPointerCapture={() => {
        if(frameDrag.current)cancelFrame();
        if (interaction.current) finish(true);
      }}
    >
      <div
        ref={plane}
        className="ui-react-editor"
        data-ui-editor-mode={editMode ? 'edit' : 'preview'}
        data-ui-preview-picking={previewSession && editMode ? '' : undefined}
        data-ui-runtime-preview={runtimePreview?.displayMode}
        style={{
          ...backgroundStyle(background),
          width: frame.width,
          height: frame.height,
          overflow: presentation ? 'hidden' : undefined,
          transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})`,
        }}
      >
        {editMode && showGrid && background.mode !== 'default' && <div className="canvas-background-grid"
          style={{backgroundSize: `${document.canvas.gridSize}px ${document.canvas.gridSize}px`}}/>}
        <UiDocumentView itemScopes={itemScopes}
          hiddenVisuals={editMode ? hidden : undefined}
          document={presentation?.document ?? effectiveDocument}
          registry={registry}
          mode={editMode && !previewSession ? 'edit' : 'preview'}
          onAction={editMode?undefined:onAction}
          pixelRatio={presentation?.pixelRatio}
          style={
            presentation
              ? {
                  position: 'absolute',
                  left: presentation.left,
                  top: presentation.top,
                  transformOrigin: 'top left',
                  transform: `scale(${presentation.scale})`,
                  background: 'transparent',
                }
              : { overflow: 'visible', background: 'transparent' }
          }
        />
        {adjusting && <div className="player-frame-tools" style={{'--unit':1/viewport.zoom} as React.CSSProperties}>
          {edges.map(edge=><span key={edge} data-frame-edge={edge}/>)}
        </div>}
        {(adjusting || showReferenceFrame) && (
          <div
            className="ui-player-reference"
            data-ui-reference-frame
            aria-label={`玩家可视区域 ${frame.width} × ${frame.height}`}
            style={{ width: frame.width, height: frame.height, borderWidth: 2 / viewport.zoom }}
          >
            <span
              style={{
                fontSize: 11 / viewport.zoom,
                top: presentation ? 4 / viewport.zoom : -25 / viewport.zoom,
                left: 5 / viewport.zoom,
              }}
            >
              玩家可视区域 · {label(frame)}
            </span>
          </div>
        )}
        {editMode && (
          <div style={presentation?{position:'absolute',pointerEvents:'none',zIndex:2147483646,left:presentation.left,top:presentation.top,width:document.canvas.width,height:document.canvas.height,transformOrigin:'top left',transform:'scale('+presentation.scale+')'}:{display:'contents'}}>
            <CanvasOverlay
              {...{ document, viewport:{...viewport,zoom:editZoom}, safe, box }}
              selectedIds={adjusting ? [] : selectedIds.filter((id) => !hidden.has(id))}
            />
            <div className="ui-edit-overlay">
              <Guides guides={guides} z={editZoom} />
              {!adjusting && single &&
                resolveUiNode(document, single)?.visible &&
                (alt ? (
                  <Measure
                    doc={document}
                    node={single}
                    store={store}
                    done={() => measure(false)}
                    target={hover}
                    z={editZoom}
                  />
                ) : anchors ? (
                  <Anchors doc={document} node={single} store={store} z={editZoom} />
                ) : null)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
