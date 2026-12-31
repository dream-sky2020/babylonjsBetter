import {PreviewEditStore} from './PreviewEditStore';
import {frameHint, presetSize, ratios, type Size} from '../shared/playerFrame';
import { NodeCssEditor, type CssCursor } from './NodeCssEditor';
import { CssEditorWindow } from './CssEditorWindow';
import {BackgroundPicker,type CanvasBackground} from './CanvasBackground';
import {RuntimeFields} from './RuntimeFields';
import {UIPreviewScript,mounts} from '@/core/ui-script'
import {useScriptCatalog} from './useScriptCatalog'
import {PreviewNode,PreviewFieldStatus,useLivePreview} from './RuntimePanel';
import './runtime.css';
import {UiObjectTree,displayIds as orderTreeIds} from './UiObjectTree';
import {pivotRect} from './CanvasTools';
import {Arrangement} from './Arrangement';
import {Compare,sizes} from './Compare';
import {HistoryPanel} from './HistoryPanel';
import { FlowInspector, canConvertFlow } from './FlowInspector';
import {useIsolation} from './useIsolation';
import {modes,type Flow} from './conversion';
import './precision.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createDialoguePreviewPreset,
  loadDialoguePreviewPresetLibrary,
  saveDialoguePreviewPresetLibrary,
  type DialoguePreviewPreset,
} from '@/core/dialogue-preview';
import { getDialogueUiIssues } from '@/core/dialogue-preview/dialogueUiCompatibility';
import { parseUiDocument,applyUiAnchorPreset, convertUiNodeToAbsolute, convertUiNodeToRectTransform, getUiLayoutParentRect, resolveUiNode, setUiNodeWorldRect, UiDocumentStore, type UiDefinition, type UiNode, type UiPropertyField } from '@/core/ui-document';
import { canReparentUiNode, reparentUiNode, duplicateUiSubtree } from '@/core/ui-document';
import { createReactUiDefinitionRegistry } from '@/core/ui-document/react/uiReactDefinitions';
import type { UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';
import { UiReactEditor } from './UiReactEditor';
import { UiBindingEditor } from './UiBindingEditor';
import { canPasteUiNodes, canRemoveUiNodes, copyUiNodes, pasteUiNodes, removeUiNodes, type UiNodeClipboard } from '@/core/ui-document/uiDocument.clipboard';
import { reactUiPrefabs } from '@/core/ui/prefabs/catalog';
import { openCommandMenuAtPoint, closeCommandMenu } from '@/core/ui/menu';
import { buildUiPrefabMenu } from './uiPrefabMenu';
import { InspectorPanel, InspectorSection, type EditorHierarchyDropIntent } from '@/core/ui/editor-kit';
import { UiPreviewWorkbench } from './UiPreviewWorkbench';
import { readUiPreviewWorkspace, type UiPreviewWorkspace } from './uiPreviewWorkspace';
import { isFlow, managedByParent } from '@/core/ui-document/uiAutoLayout';
import { visualMatrix } from '@/core/ui-document/uiVisualTransform';
import { Library,Migrate,useList,download } from './Library';
import { Assets } from './Assets';
import './tools.css';
import { MultiGeometry,geometryMenu } from './GeometryTools';
import { SharedFields } from './SharedFields';
import { NumberField } from './Numeric';
import { normalizedPath, validKey, diagnose, expandBranch, expression } from './editing';
import { publicPaths } from './VisualControls';
import { SliceEditor } from './SliceEditor';
import {PropertyControl,setProp} from './PropertyControl';
import {selectionCommands} from './selectionCommands';
import './ui-preview-canvas-lab.css';

function MissingPrefabWarning({ types }: { types: string[] }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div className="ui-prefab-warning" role="alert">
      <div><strong>当前预设缺少 UI 预制件：{types.join('、')}</strong>
        <div>节点参数已保留，可在底部「组件定义检查」中定位。</div>
      </div>
      <button type="button" onClick={() => setDismissed(true)}>关闭</button>
    </div>
  );
}

const registry = createReactUiDefinitionRegistry();
// Menu shortcuts create ordinary editable groups/images. Documents need no extra component types.
const menuPrefabs: (typeof reactUiPrefabs[number] & { menuKey?: string })[] = [...reactUiPrefabs];
function shortcut(type:string, menuKey:string, label:string, props:Record<string,unknown>) {
  const base = reactUiPrefabs.find(item => item.definition.type === type);
  if (!base) return;
  menuPrefabs.push({ ...base, menuKey, definition:{ ...base.definition, label,
    createDefaultProps:() => ({ ...base.definition.createDefaultProps(), ...props }),
  } });
}
shortcut('image','image-sliced','九宫格图片',{imageMode:'sliced'});
shortcut('image','image-tiled','平铺图片',{imageMode:'tiled'});
shortcut('image','image-filled','填充图片',{imageMode:'filled',amount:.65});
shortcut('group','horizontal','横向布局',{flow:'horizontal'});
shortcut('group','vertical','纵向布局',{flow:'vertical'});
shortcut('group','grid','网格布局',{flow:'grid'});
shortcut('group','clip','矩形裁剪',{viewport:'clip'});
shortcut('group','scroll','滚动容器',{flow:'vertical',viewport:'scrollY'});
shortcut('group','fit','内容自适应容器',{flow:'vertical',fitWidth:true,fitHeight:true});
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const runtimePreviewSizes=sizes.map(v=>{const [width,height]=v.split('x').map(Number);return {width,height}});
const previewSizeKey = (size: { width: number; height: number }) => `${size.width}x${size.height}`;
const anchorPresets = [
  ['左上', 0, 0, 0, 0], ['上中', .5, 0, .5, 0], ['右上', 1, 0, 1, 0],
  ['左中', 0, .5, 0, .5], ['中心', .5, .5, .5, .5], ['右中', 1, .5, 1, .5],
  ['左下', 0, 1, 0, 1], ['下中', .5, 1, .5, 1], ['右下', 1, 1, 1, 1],
  ['横向拉伸', 0, .5, 1, .5], ['纵向拉伸', .5, 0, .5, 1], ['全拉伸', 0, 0, 1, 1],
] as const;




function Rename({name,save,close}:{name:string;save(v:string):void;close():void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{ref.current?.showModal();ref.current?.querySelector('input')?.select();},[]);
  return <dialog ref={ref} className="ui-tools-dialog" onClose={close}><form onSubmit={e=>{
    e.preventDefault();const value=String(new FormData(e.currentTarget).get('name')).trim();
    if(value){save(value);close();}
  }}><strong>重命名节点</strong> <input autoFocus name="name" defaultValue={name} required/> <button>确定</button> <button type="button" onClick={close}>取消</button></form></dialog>;
}

export const UiPreviewCanvasLab: React.FC = () => {

  const [workspace, setWorkspace] = useState<UiPreviewWorkspace>(() => readUiPreviewWorkspace(localStorage, window.innerWidth));

  const canvasShellRef = useRef<HTMLDivElement>(null);
  const menuFrame = useRef<number | null>(null);
  const clipboard = useRef<{ content: UiNodeClipboard; cut: boolean } | null>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [autoFit, setAutoFit] = useState(true);
  const [stores, setStores] = useState(() => new Map<string, UiDocumentStore>()); const unsubscribersRef = useRef<(() => void)[]>([]);
  const [revision, setRevision] = useState(0); const [activeKey, setActiveKey] = useState(''); const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [message, setMessage] = useState('正在载入界面预设…'); const [isError, setIsError] = useState(false); const [saving, setSaving] = useState(false);
  const [keepWorldPosition, setKeepWorldPosition] = useState(true);

  const [background,setBackground]=useState<CanvasBackground>({mode:'default'});
  const [runtimeIds,setRuntimeIds]=useState<string[]>([])
  const [runtimeExpanded,setRuntimeExpanded]=useState(new Set<string>())
  const [editMode, setEditMode] = useState(true); const [showGrid, setShowGrid] = useState(true); const [snapToGrid, setSnapToGrid] = useState(false);
  const [viewport, setViewport] = useState({ zoom: new URLSearchParams(window.location.search).get('preset') === 'equipment_ui' ? .65 : 1, panX: 0, panY: 0 });
  const [previewSize, setPreviewSize] = useState('');
  const [previewDisplayMode, setPreviewDisplayMode] = useState<UiDisplayMode>('viewport');
  const [expandedUiIds, setExpandedUiIds] = useState<Set<string>>(() => new Set());
  const [newKey, setNewKey] = useState('new_ui'); const [newName, setNewName] = useState('新界面');
  const [tool,setTool]=useState<'compare'|'history'|'arrange'|'library'|'assets'|'transfer'|''>('');
  const [anchors,setAnchors]=useState(false);
  const [smart,setSmart]=useState(['edge','center','equal','size']);
  const [mock,setMock]=useState<Record<string,Record<string,unknown>>>({});
  const baseline=useRef(new Map<string,DialoguePreviewPreset>());
  const [transferIds,setTransfer]=useState<string[]>([]);
  const [tabs,setTabs]=useState<string[]>([]);
  const [recent,setRecent]=useList('uiLab.recentPresets');
  const sessions=useRef(new Map<string,{selected:string[];expanded:Set<string>;auto:boolean;view:{zoom:number;panX:number;panY:number};sections:Record<string,boolean>}>());
  const [renameId,setRenameId]=useState('');
  const [template, setTemplate] = useState('blank');
  const [size, setSize] = useState({ width:1920, height:1080 });
  useEffect(() => {
    setAdjusting(false);
    closeCommandMenu();
    return () => { closeCommandMenu(); if (menuFrame.current !== null) cancelAnimationFrame(menuFrame.current); };
  }, [activeKey, editMode]);
  const selectedId = selectedIds.at(-1) ?? ''; const store = stores.get(activeKey);
  // The store is mutable; explicitly invalidate snapshots so React Compiler cannot reuse stale reads.
  const preset = useMemo(() => { void revision; return store?.getDocument(); }, [store, revision]);
  const history = useMemo(() => { void revision; return { canUndo: store?.canUndo ?? false, canRedo: store?.canRedo ?? false }; }, [store, revision]);
  const {scope,hidden,muted,exitIsolation,resetVisibility,toggleHidden,enterIsolation}=useIsolation(preset,editMode,selectedIds,setSelectedIds,viewport,setViewport,autoFit,setAutoFit,canvasShellRef);
  const [editScripts,enableEditScripts]=useState(true)
  const [scriptRevision,reloadScripts]=useState(0)
  const catalog=useScriptCatalog(preset,editMode,scriptRevision,editScripts)
  const runtimeContext=catalog.view?.values
  const liveValues=useMemo(()=>({...preset?.previewContext,...runtimeContext,...mock[activeKey]}),[preset,runtimeContext,mock,activeKey]);
  const {live,generation,reset}=useLivePreview(editMode?undefined:preset,liveValues,canvasShellRef);
  const liveDoc=live?.view.document
  const visibleSelection=liveDoc?runtimeIds.filter(id=>liveDoc.nodes[id]):selectedIds
  const runtimeId=visibleSelection.at(-1)??''
  useEffect(()=>{
    closeCommandMenu()
    setRenameId('')
    if(!live)return
    setRuntimeIds(selectedIds.filter(id=>live.view.document.nodes[id]))
    const expanded=new Set(expandedUiIds)
    for(const id of selectedIds)for(let p=live.view.document.nodes[id]?.parentId;p;p=live.view.document.nodes[p]?.parentId)expanded.add(p)
    setRuntimeExpanded(expanded)
  },[live?.tree])
  useEffect(()=>{
    if(!liveDoc)return
    if(runtimeIds.some(id=>!liveDoc.nodes[id]))setRuntimeIds(visibleSelection)
    if([...runtimeExpanded].some(id=>!liveDoc.nodes[id]))setRuntimeExpanded(new Set([...runtimeExpanded].filter(id=>liveDoc.nodes[id])))
  },[liveDoc])
  const selectedPreviewSize = !editMode && runtimePreviewSizes.find(size => previewSizeKey(size) === previewSize);
  const runtimePreview = selectedPreviewSize ? { ...selectedPreviewSize, displayMode: previewDisplayMode } : undefined;
  const previewEditor=useMemo(()=>live&&new PreviewEditStore(live.source,live.tree,live.scripts,type=>registry.get(type)),[live?.tree,live?.scripts])
  const activeStore=previewEditor??store
  const activeDoc=useMemo(()=>{
    if(!previewEditor||!liveDoc)return preset
    previewEditor.setViewport(selectedPreviewSize&&previewDisplayMode==='viewport'?selectedPreviewSize:undefined)
    return previewEditor.getDocument()
  },[previewEditor,liveDoc,preset,selectedPreviewSize,previewDisplayMode])
  const selected=activeDoc?.nodes[visibleSelection.at(-1)??'']
  const definition=selected?registry.get(selected.type):undefined
  const [selectTool,setSelectTool]=useState(false)
  const [temporaryPick,setTemporaryPick]=useState(false)
  const picking=!!live&&(selectTool||temporaryPick)
  useEffect(()=>{
    setSelectTool(false);setTemporaryPick(false);setCssWindow(null)
    if(!live)return
    const press=(e:KeyboardEvent)=>{
      if(e.key==='Alt'&&!e.ctrlKey&&!(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable=true],.monaco-editor'))){
        e.preventDefault();setTemporaryPick(true)
      }
    }
    const release=()=>setTemporaryPick(false)
    const up=(e:KeyboardEvent)=>{if(e.key==='Alt')release()}
    window.addEventListener('keydown',press,true);window.addEventListener('keyup',up);window.addEventListener('blur',release)
    return ()=>{window.removeEventListener('keydown',press,true);window.removeEventListener('keyup',up);window.removeEventListener('blur',release)}
  },[live?.tree])
  const [cssWindow,setCssWindow]=useState<{preset:string;pin:string}|null>(null);
  const cssCursor=useRef<CssCursor|null>(null);
  const cssOpen=cssWindow?.preset===activeKey;
  const pinned=cssOpen && cssWindow.pin && activeDoc?.nodes[cssWindow.pin];
  const cssTarget=pinned || (visibleSelection.length===1 ? selected : undefined);
  useEffect(()=>{
    if(!cssOpen){setCssWindow(null);cssCursor.current=null}
    else if(cssWindow.pin && !pinned)setCssWindow({preset:activeKey,pin:''});
  },[cssOpen,cssWindow,pinned,activeKey]);
  const canvasWidth = runtimePreview?.width ?? preset?.canvas.width;
  const canvasHeight = runtimePreview?.height ?? preset?.canvas.height;
  const canvasKey = preset?.presetKey;
  useEffect(() => {
    const shell = canvasShellRef.current; if (!shell || !canvasWidth || !canvasHeight || !autoFit) return;
    const fit = () => setViewport({ zoom: clamp(Math.min((shell.clientWidth - 120) / canvasWidth, (shell.clientHeight - 140) / canvasHeight, 1), .1, 3), panX: 0, panY: 0 });
    const observer = new ResizeObserver(fit); observer.observe(shell); return () => observer.disconnect();
  }, [autoFit, canvasWidth, canvasHeight, canvasKey]);
  const dirty = useMemo(() => { void revision; return [...stores.values()].some((item) => item.dirty); }, [revision, stores]);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const subscribeStore = useCallback((nextStore: UiDocumentStore) => { unsubscribersRef.current.push(nextStore.subscribe(refresh)); }, [refresh]);

  const load = useCallback(async () => {
    try {
      const library = await loadDialoguePreviewPresetLibrary(); unsubscribersRef.current.forEach((unsubscribe) => unsubscribe()); unsubscribersRef.current = [];
      baseline.current=new Map(Object.entries(library));
      const nextStores = new Map(Object.entries(library).map(([key, document]) => [key, new UiDocumentStore(document)] as const)); nextStores.forEach(subscribeStore); setStores(nextStores);
      const requested = new URLSearchParams(window.location.search).get('preset'); const key = requested && library[requested] ? requested : Object.keys(library)[0] ?? ''; setTabs([key]);setRecent([key,...recent.filter(k=>k!==key)].slice(0,20));setActiveKey(key); setSelectedIds([]); setMessage(`已载入 ${Object.keys(library).length} 个界面预设。`); setIsError(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : String(error)); setIsError(true); }
  }, [subscribeStore]);
  // Initial async repository hydration is the intended external synchronization for this Lab.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); return () => unsubscribersRef.current.forEach((unsubscribe) => unsubscribe()); }, [load]);
  const copySelection = useCallback((ids: readonly string[] = selectedIds) => {
    if (!store || !editMode) return false;
    const content = copyUiNodes(store.getDocument(), ids); if (!content) return false;
    clipboard.current = { content, cut: false }; return true;
  }, [store, editMode, selectedIds]);
  const removeSelection = useCallback((ids: readonly string[] = selectedIds, cut = false) => {
    if (!store || !editMode || !canRemoveUiNodes(store.getDocument(), ids)) return false;
    const content = cut ? copyUiNodes(store.getDocument(), ids) : null;
    store.mutate(cut ? '剪切 UI 选区' : '删除 UI 选区', draft => removeUiNodes(draft, ids));
    if (content) clipboard.current = { content, cut: true };
    setSelectedIds([]); refresh(); return true;
  }, [store, editMode, selectedIds, refresh]);
  const pasteSelection = useCallback((parentId: string | null = null, point?: { x: number; y: number }) => {
    const copied = clipboard.current;
    if (!store || !editMode || !copied || !canPasteUiNodes(store.getDocument(), parentId)) return false;
    let ids: string[] = [];
    store.mutate(copied.cut ? '粘贴剪切的 UI' : '粘贴 UI 副本', draft => { ids = pasteUiNodes(draft, copied.content, parentId, point, copied.cut); });
    if (copied.cut) clipboard.current = null;
    if (parentId) setExpandedUiIds(current => new Set([...current, parentId]));
    setSelectedIds(ids); refresh(); return true;
  }, [store, editMode, refresh]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('[data-ui-control]')) return;
      if (document.querySelector('dialog[open]') || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLElement && target.isContentEditable)) return;
      const activeStore = stores.get(activeKey); if (!activeStore || activeStore.inTransaction) return;
      const modified = event.ctrlKey || event.metaKey; const key = event.key.toLowerCase();
      const redo = modified && (key === 'y' || (key === 'z' && event.shiftKey)); const undo = modified && key === 'z' && !event.shiftKey;
      let handled = false;
      if(modified&&key==='p'){setTool('library');handled=true;}
      else if(!editMode)return;
      else if(!modified&&!event.altKey&&!event.shiftKey&&key==='v'){
        if(!event.repeat)setAdjusting(value=>!value);
        handled=true;
      }
      else if(adjusting && key==='escape'){setAdjusting(false);handled=true;}
      else if(adjusting && !(undo||redo))return;
      else if(key==='escape'&&scope){exitIsolation();handled=true;}
      else if (key==='f2' && editMode && selectedId && !resolveUiNode(activeStore.getDocument(),selectedId)?.locked) {setRenameId(selectedId);handled=true;}
      else if (modified && key==='f'){window.document.querySelector<HTMLInputElement>('.editor-hierarchy-search input')?.focus();handled=true;}
      else if (undo) handled = activeStore.undo();
      else if (redo) handled = activeStore.redo();
      else if (modified && !event.shiftKey && key === 'c') handled = copySelection();
      else if (modified && !event.shiftKey && key === 'x') handled = removeSelection(selectedIds, true);
      else if (modified && !event.shiftKey && key === 'v') handled = pasteSelection(selectedIds.length === 1 && activeStore.getDocument().nodes[selectedIds[0]] ? selectedIds[0] : null);
      else if (!modified && !event.altKey && key === 'delete') handled = removeSelection();
      if (handled) { event.preventDefault(); closeCommandMenu(); refresh(); }
    };
    window.addEventListener('keydown', onKeyDown); return () => window.removeEventListener('keydown', onKeyDown);
  }, [adjusting,exitIsolation,scope,activeKey, refresh, stores, selectedIds,editMode,selectedId, copySelection, removeSelection, pasteSelection]);
  const changeFrame = ({width,height}: Size) => {
    if (!store || !preset || (width===preset.canvas.width && height===preset.canvas.height)) return;
    store.mutate('调整玩家可视区域',draft=>{draft.canvas.width=width;draft.canvas.height=height;});
    refresh();
  };
  const updateNode = (label: string, mutation: (node: UiNode) => void) => { if (!activeStore || !selected) return; activeStore.updateNode(selected.id, label, mutation); refresh(); };
  const updateMargin = (side: 'left' | 'right' | 'top' | 'bottom', value: number) => {
    if (!activeStore || !selected) return; activeStore.mutate(`修改${side}边距`, (draft) => { const node = draft.nodes[selected.id]; if (!node) return; const resolved = resolveUiNode(draft, node); const parent = getUiLayoutParentRect(draft, node); if (!resolved || !parent) return; const rect = { ...resolved.layout };
      if (side === 'left') { const right = rect.x + rect.width; rect.x = parent.x + value; rect.width = Math.max(8, right - rect.x); }
      else if (side === 'right') rect.width = Math.max(8, parent.x + parent.width - value - rect.x);
      else if (side === 'top') { const bottom = rect.y + rect.height; rect.y = parent.y + value; rect.height = Math.max(8, bottom - rect.y); }
      else rect.height = Math.max(8, parent.y + parent.height - value - rect.y); setUiNodeWorldRect(draft, node, rect);
    }); refresh();
  };
  const changeSelection = (ids: string[], mode: 'replace' | 'toggle' = 'replace') => {
    if(liveDoc)setRuntimeExpanded(old=>{
      const next=new Set(old)
      for(const id of ids)for(let p=liveDoc.nodes[id]?.parentId;p;p=liveDoc.nodes[p]?.parentId)next.add(p)
      return next
    })
    const setSelection=live?setRuntimeIds:setSelectedIds
    setSelection((current) => {
    if (mode === 'replace') return [...new Set(ids)]; const next = new Set(current); ids.forEach((id) => { if (next.has(id)) next.delete(id); else next.add(id); }); return [...next];
  });}
  const {alignSelection,groupSelection,ungroupSelected}=selectionCommands(activeStore,visibleSelection,selected,live?setRuntimeIds:setSelectedIds,refresh);
  const moveHierarchyNodes = (intent: EditorHierarchyDropIntent) => {
    if (!store || (!editMode&&!live)) return; const document = liveDoc??store.getDocument(); const selectedSet = new Set(intent.sourceIds);
    const movingIds = intent.sourceIds.filter((id) => {
      const node = document.nodes[id]; if (!node || resolveUiNode(document, node)?.locked) return false;
      let parentId = node.parentId; while (parentId) { if (selectedSet.has(parentId)) return false; parentId = document.nodes[parentId]?.parentId ?? null; } return true;
    });
    if (!movingIds.length || !movingIds.every(id => canReparentUiNode(document, id, intent.parentId))) return;
    const displayIds = (ids:string[]) => orderTreeIds(document,ids);
    const displayOrder: string[] = []; const visit = (ids: string[]) => displayIds(ids).forEach((id) => { displayOrder.push(id); visit(document.nodes[id]?.childIds ?? []); }); visit(document.rootIds);
    const order = new Map(displayOrder.map((id, index) => [id, index])); movingIds.sort((left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0));
    const worlds = new Map(movingIds.map((id) => [id, resolveUiNode(document, id)?.layout]));
    const label = intent.placement === 'inside' ? '移入父节点' : intent.placement === 'root-end' ? '移至根层级' : '重排 UI 节点';
    if(live){
      const {tree,view}=live
      const parent=intent.parentId
      if(movingIds.some(id=>view.items.has(id)) || (parent&&!tree.source.nodes[parent]))return
      const siblings=parent?document.nodes[parent].childIds:document.rootIds
      const ordered=displayIds(siblings).filter(id=>!movingIds.includes(id))
      const target=intent.targetId?ordered.indexOf(intent.targetId):-1
      const index=target<0||intent.placement==='inside'?ordered.length:target+Number(intent.placement==='after')
      ordered.splice(index,0,...movingIds)
      tree.batch(()=>{
        for(const id of movingIds)tree.setParent(id,parent)
        const raw=parent?tree.source.nodes[parent].childIds:tree.source.rootIds
        const slots=raw.flatMap((id,i)=>document.nodes[id]?[i]:[])
        ordered.forEach((id,i)=>{
          tree.setSiblingIndex(id,slots[i]??i)
          if(!isFlow(document.nodes[parent??'']))tree.setLayout(id,{...tree.source.nodes[id].layout,zIndex:ordered.length-i-1})
        })
      })
      if(parent)setRuntimeExpanded(old=>new Set([...old,parent]))
      setRuntimeIds(movingIds)
      return
    }
    store.mutate(label, (draft) => {
      movingIds.forEach((id) => { const node = draft.nodes[id]; if (!node) return; if (node.parentId) { const parent = draft.nodes[node.parentId]; if (parent) parent.childIds = parent.childIds.filter(childId => childId !== id); } else draft.rootIds = draft.rootIds.filter(rootId => rootId !== id); });
      const parentId = intent.parentId; const siblings = parentId ? draft.nodes[parentId]?.childIds : draft.rootIds; if (!siblings) return;
      const ordered = parentId && isFlow(draft.nodes[parentId]) ? [...siblings] : siblings.map((id, index) => ({ id, index })).sort((left, right) => (draft.nodes[right.id]?.layout.zIndex ?? 0) - (draft.nodes[left.id]?.layout.zIndex ?? 0) || left.index - right.index).map(entry => entry.id);
      let insertIndex = Math.min(intent.targetIndex, ordered.length);
      if (intent.targetId && intent.placement !== 'inside') { const targetIndex = ordered.indexOf(intent.targetId); if (targetIndex >= 0) insertIndex = targetIndex + (intent.placement === 'after' ? 1 : 0); }
      if (intent.placement === 'inside' || intent.placement === 'root-end') insertIndex = ordered.length;
      ordered.splice(insertIndex, 0, ...movingIds); siblings.splice(0, siblings.length, ...ordered);
      movingIds.forEach((id) => { const node = draft.nodes[id]; const world = worlds.get(id); if (!node || !world) return; const reorderOnly = node.parentId === parentId && !!parentId && isFlow(draft.nodes[parentId]);
        node.parentId = parentId;
        if (!reorderOnly) setUiNodeWorldRect(draft, node, world); });
      ordered.forEach((id, index) => { const node = draft.nodes[id]; if (node) node.layout.zIndex = ordered.length - index - 1; });
    }); if (intent.parentId) setExpandedUiIds(current => new Set([...current, intent.parentId!])); setSelectedIds(movingIds); refresh();
  };
  const save = async (currentOnly=false) => {
    const pending=[...stores].filter(([key,item])=>item.dirty&&(!currentOnly||key===activeKey)).map(([key,item])=>[key,item.getDocument()] as const);
    if(!pending.length){setMessage('没有待保存的修改');return;}
    setSaving(true);
    try {
      await saveDialoguePreviewPresetLibrary(Object.fromEntries(pending),Object.fromEntries(pending.map(([key])=>[key,baseline.current.get(key)??null])));
      pending.forEach(([key,snapshot])=>baseline.current.set(key,snapshot));
      pending.forEach(([key,snapshot])=>{const item=stores.get(key);if(item?.getDocument()===snapshot)item.markSaved();});
      setMessage('已保存 '+pending.length+' 个修改过的预设');setIsError(false);refresh();
    }catch(error){setMessage(String(error));setIsError(true);}finally{setSaving(false);}
  };
  useEffect(()=>{
    const shortcut=(event:KeyboardEvent)=>{
      if(!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='s')return;
      event.preventDefault();
      if(saving||document.querySelector('dialog[open]'))return;
      if(document.activeElement instanceof HTMLInputElement)document.activeElement.blur();
      void save(!event.shiftKey);
    };
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  });
  const addNode = (entry: UiDefinition, parentId: string | null, point?: { x: number; y: number }) => {
    if (!store || !preset || (!editMode&&!live)) return;
    if(!live&&!parentId&&scope)parentId=scope;
    const document = live?.tree.getSnapshot().document??store.getDocument();
    const parent = parentId ? resolveUiNode(document, parentId) : undefined;
    if (parentId && (!parent || parent.locked)) return;
    let index = 1; while ((live?.tree.source??document).nodes[`${entry.type}-${index}`]) index += 1; const id = `${entry.type}-${index}`;
    const bounds = parent?.layout ?? { x: 0, y: 0, width: document.canvas.width, height: document.canvas.height };
    if (point && parentId) point = visualMatrix(document,parentId).inverse().transformPoint(point);
    const position = point ? { x: point.x - bounds.x - bounds.width / 2, y: point.y - bounds.y - bounds.height / 2 } : { x: 0, y: 0 };
    const node:UiNode={ id, type: entry.type, definitionVersion: entry.version, name: `${entry.label} ${index}`, parentId, childIds: [], layout: { mode: 'rect-transform', anchorMin: { x: .5, y: .5 }, anchorMax: { x: .5, y: .5 }, pivot: { x: .5, y: .5 }, anchoredPosition: position, sizeDelta: { x: entry.defaultSize.width, y: entry.defaultSize.height }, relativeTo: 'parent', zIndex: Math.max(-1, ...(parentId ? document.nodes[parentId].childIds : document.rootIds).map(sibling => document.nodes[sibling].layout.zIndex)) + 1 }, visible: true, locked: false, opacity: 1, props: entry.createDefaultProps() };
    if(live){
      live.tree.createNode(node)
      if(parentId)setRuntimeExpanded(old=>new Set([...old,parentId]))
      setRuntimeIds([id])
      return
    }
    store.addNode(node)
    if (parentId) setExpandedUiIds(current => new Set([...current, parentId]));
    setSelectedIds([id]); refresh();
  };
  const copyJson=async(ids:string[],file=false)=>{
    if(!preset)return;
    const clip=copyUiNodes(preset,ids);
    if(!clip)return;
    clip.roots.forEach(id=>{
      const n=clip.nodes[id];n.parentId=null;
      n.layout={...clip.rects[id],mode:'absolute',zIndex:n.layout.zIndex};
    });
    const data={schemaVersion:2,presetKey:'ui_fragment',name:'UI 选区',canvas:preset.canvas,rootIds:clip.roots,nodes:clip.nodes};
    if(file){download(data,'ui_fragment');return;}
    try{await navigator.clipboard.writeText(JSON.stringify(data,null,2));setMessage('已复制子树 JSON');}
    catch{setMessage('剪贴板不可用，可选择导出子树文件');}
  };
  const pasteJson=async(parent:string|null,file=false)=>{
    if(!store)return;
    try{
      let raw:string;
      if(file){
        const input=document.createElement('input');input.type='file';input.accept='.json';
        const f=await new Promise<File|undefined>(done=>{input.onchange=()=>done(input.files?.[0]);input.oncancel=()=>done(undefined);input.click();});
        if(!f)return;
        raw=await f.text();
      }else raw=await navigator.clipboard.readText();
      const fragment=parseUiDocument(JSON.parse(raw));
      const content=copyUiNodes(fragment,fragment.rootIds);
      if(!content)throw Error('没有可粘贴的节点');
      let ids:string[]=[];
      store.mutate('导入 UI 子树',draft=>{ids=pasteUiNodes(draft,content,parent);});
      setSelectedIds(ids);setIsError(false);
    }catch(err){setMessage('无法导入子树：'+String(err));setIsError(true);}
  };
  const openAddMenu = (x: number, y: number, parentId: string | null = null, point?: { x: number; y: number }) => {
    if (!store) return;
    if(live){
      const {tree,view,scripts}=live
      const n=parentId?view.document.nodes[parentId]:undefined
      const virtual=!!n&&!tree.source.nodes[n.id]
      const locked=!!n&&!!resolveUiNode(view.document,n)?.locked
      const row=!!n&&view.items.has(n.id)
      if(n&&!runtimeIds.includes(n.id))setRuntimeIds([n.id])
      closeCommandMenu()
      openCommandMenuAtPoint(x,y,[
        { id:'add-ui',label:'添加 UI', disabled:locked||virtual,children:buildUiPrefabMenu(menuPrefabs,entry=>addNode(entry,parentId,point)) },
        {id:'rename',label:'重命名', disabled:!n||locked||virtual,action:()=>n&&setRenameId(n.id)},
        {id:'enable',label:n?.props.interactable===false?'启用交互':'禁用交互',disabled:!n||locked||virtual,action:()=>{if(n)tree.writeField(n.id,'interactable',n.props.interactable===false,'enabled')}},
        {id:'copy',label:'复制子树',disabled:!n||locked||virtual,action:()=>{
          if(!n||!tree.hasNode(n.id))return
          let id:string
          if(scripts)id=scripts.instantiate(scripts.requireNode(n.id)).id
          else{
            let i=1
            do{id=n.id+'_copy_'+i++}while(tree.hasNode(id))
            tree.cloneSubtree(n.id,{id})
          }
          setRuntimeIds([id])
        }},
        {id:'first',label:'移至首位',disabled:!n||locked||row,action:()=>{
          if(!n)return
          const siblings=n.parentId?view.document.nodes[n.parentId].childIds:view.document.rootIds
          const first=orderTreeIds(view.document,siblings)[0]
          if(first!==n.id)moveHierarchyNodes({sourceIds:[n.id],parentId:n.parentId,targetId:first,targetIndex:0,placement:'before'})
        }},
        {type:'separator'},
        {id:'remove',label:row?'由列表数据管理':'删除节点',disabled:!n||locked||row,action:()=>{if(n&&tree.hasNode(n.id))tree.removeNode(n.id)}}
      ])
      return
    }
    if (!editMode) return;
    if(!parentId&&scope)parentId=scope;
    const parent = parentId ? resolveUiNode(store.getDocument(), parentId) : undefined;
    const targets = parentId && !selectedIds.includes(parentId) ? [parentId] : selectedIds;
    if (parentId && !selectedIds.includes(parentId)) setSelectedIds([parentId]);
    if (menuFrame.current !== null) cancelAnimationFrame(menuFrame.current);
    closeCommandMenu();
    // Let selection-driven hierarchy/inspector scrolling settle before opening
    // the shared menu, whose normal scroll behavior dismisses it.
    menuFrame.current = requestAnimationFrame(() => {
      menuFrame.current = requestAnimationFrame(() => {
        menuFrame.current = null;
        const document = store.getDocument();
        const removable = canRemoveUiNodes(document, targets);
        openCommandMenuAtPoint(x, y, [
          { id: 'add-ui', label: '添加 UI', disabled: Boolean(parent?.locked), children: buildUiPrefabMenu(menuPrefabs, entry => addNode(entry, parentId, point)) },
          { type: 'separator' },
          { id:'subtree',label:'子树 JSON',children:[
            {id:'copy-json',label:'复制子树 JSON',disabled:!targets.length,action:()=>void copyJson(targets)},
            {id:'paste-json',label:'从剪贴板粘贴',disabled:!!parent?.locked,action:()=>void pasteJson(parentId)},
            {id:'save-json',label:'导出子树文件',disabled:!targets.length,action:()=>void copyJson(targets,true)},
            {id:'load-json',label:'导入子树文件',disabled:!!parent?.locked,action:()=>void pasteJson(parentId,true)},
          ]},
          { id:'transfer',label:'跨预设复制 / 移动…',disabled:!targets.length,action:()=>{setTransfer(targets);setTool('transfer');} },
          {id:'isolate',label:'隔离编辑',disabled:!parent||parentId===scope,action:()=>{if(parentId&&parent){enterIsolation(parent);setExpandedUiIds(old=>new Set([...old,parent.id]));}}},
          {id:'temp-hide',label:parentId&&muted.includes(parentId)?'恢复临时隐藏':'临时隐藏（仅编辑）',disabled:!targets.length,action:()=>toggleHidden(targets,parentId)},
          {id:'layout-group',label:'转换为布局容器',disabled:targets.length<2||targets.some(id=>document.nodes[id]?.parentId!==document.nodes[targets[0]]?.parentId||managedByParent(document,document.nodes[id])),children:(Object.keys(modes) as Flow[]).filter(k=>k!=='free').map(k=>({id:'convert-'+k,label:modes[k],action:()=>groupSelection(k)}))},
          { id:'rename',label:'重命名',shortcut:'F2',disabled:!parent||parent.locked,action:()=>setRenameId(parentId!) },
          { id:'expand-branch',label:'展开全部子节点',disabled:!parent?.childIds.length,action:()=>setExpandedUiIds(old=>expandBranch(document.nodes,parentId!,old)) },
          { id: 'ui-copy', label: '复制', shortcut: 'Ctrl+C', disabled: !targets.some(id => document.nodes[id]), action: () => { copySelection(targets); } },
          { id: 'ui-cut', label: '剪切', shortcut: 'Ctrl+X', disabled: !removable, action: () => { removeSelection(targets, true); } },
          { id: 'ui-paste', label: '粘贴', shortcut: 'Ctrl+V', disabled: !clipboard.current || !canPasteUiNodes(document, parentId), action: () => { pasteSelection(parentId, point); } },
          { type: 'separator' },
          { id: 'ui-delete', label: '删除', shortcut: 'Delete', danger: true, disabled: !removable, action: () => { removeSelection(targets); } },
        ], parent?.locked ? '节点已锁定' : parent ? `在 ${parent.name} 上操作` : 'UI 操作');
      });
    });
  };
  const createPreset = () => {
    const key = newKey.trim(); if (!validKey(key,[...stores.keys()])) { setMessage(stores.has(key) ? '这个预设 Key 已存在。' : '预设 Key 只能使用字母、数字、下划线和连字符。'); setIsError(true); return; }
    const name = newName.trim() || key;
    const next = template === 'blank' ? {
      schemaVersion: 2 as const, presetKey:key, name, rootIds:[], nodes:{},
      canvas:{ ...size, gridSize:20, backgroundTop:'transparent', backgroundBottom:'transparent' },
    } : createDialoguePreviewPreset(key, name);
    registerPreset(next);
  };
  const showActualResolution = () => {
    const pixelRatio = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
    setAutoFit(false);
    setViewport({ zoom: 1 / pixelRatio, panX: 0, panY: 0 });
    setWorkspace(current => ({ ...current, referenceFrameVisible: true }));
  };
  const switchPreset = (key:string,ids?:string[])=>{
    if(!key||key===activeKey)return;
    resetVisibility();setAnchors(false);
    sessions.current.set(activeKey,{selected:selectedIds,expanded:expandedUiIds,auto:autoFit,view:viewport,sections:workspace.sections});
    const saved=sessions.current.get(key);
    setTabs(old=>old.includes(key)?old:[...old,key]);
    setRecent([key,...recent.filter(k=>k!==key)].slice(0,20));
    setActiveKey(key);setSelectedIds((ids??saved?.selected??[]).filter(id=>stores.get(key)?.getDocument().nodes[id]));setExpandedUiIds(saved?.expanded??new Set());
    setAutoFit(saved?.auto??true);setViewport(saved?.view??{zoom:1,panX:0,panY:0});
    setWorkspace(w=>({...w,sections:saved?.sections??{}}));
  };
  const registerPreset=(next:DialoguePreviewPreset)=>{
    const item=new UiDocumentStore(next,false);subscribeStore(item);
    setStores(old=>new Map(old).set(next.presetKey,item));switchPreset(next.presetKey);
    setMessage('已创建 '+next.name+'，保存全部后写入');setIsError(false);
  };

  if (!store || !preset || !activeStore || !activeDoc) return <main className="preview-empty"><h1>React UI Layout Lab</h1><p className={isError ? 'is-error' : ''}>{message}</p><button onClick={() => void load()}>重新加载</button></main>;
  const changeDimension = (axis:'width'|'height', value:number) => {
    if (!selectedResolved || !selected || !activeStore) return;
    const rect = selectedResolved.layout;
    const delta = selected.layout.mode === 'rect-transform' ? selected.layout.sizeDelta[axis === 'width' ? 'x':'y'] : rect[axis];
    const next = Math.max(8, flowParent ? value : rect[axis] + value - delta);
    const ratio = selected.props.uiLockAspect ? Math.max(next / rect[axis], 8 / rect.width, 8 / rect.height) : 1;
    const width = axis === 'width' && !selected.props.uiLockAspect ? next : rect.width * ratio;
    const height = axis === 'height' && !selected.props.uiLockAspect ? next : rect.height * ratio;
    if (flowParent && selectedParentRect) {
      updateNode('修改自动布局中的尺寸', node => {
        const l = node.layout;
        if (l.mode === 'absolute') {
          l[axis] = next;
          if (node.props.uiLockAspect) { l.width = width; l.height = height; }
        } else {
          if (axis === 'width' || node.props.uiLockAspect)
            l.sizeDelta.x = width - (flowParent.props.fitWidth ? 0 : selectedParentRect.width) * (l.anchorMax.x-l.anchorMin.x);
          if (axis === 'height' || node.props.uiLockAspect)
            l.sizeDelta.y = height - (flowParent.props.fitHeight ? 0 : selectedParentRect.height) * (l.anchorMax.y-l.anchorMin.y);
        }
      });
      return;
    }
    const pivot = selected.layout.mode === 'rect-transform' ? selected.layout.pivot : {x:0,y:0};
    activeStore.mutate('修改尺寸',draft => setUiNodeWorldRect(draft,draft.nodes[selected.id],{
      x:rect.x+(rect.width-width)*pivot.x,y:rect.y+(rect.height-height)*pivot.y,width,height,
    }));
    refresh();
  };
  const chosenNodes = visibleSelection.map(id=>activeDoc.nodes[id]).filter((node):node is UiNode=>Boolean(node));
  const groups = new Map<string, UiPropertyField[]>();
  const values = { ...definition?.createDefaultProps(), ...selected?.props };
  definition?.fields.forEach(field => {
    if (field.when && !field.when(values)) return;
    if(!chosenNodes.every(n=>{
      const def=registry.get(n.type);
      const match=def?.fields.find(f=>f.path===field.path&&f.control===field.control);
      return match && (!match.when||match.when({...def?.createDefaultProps(),...n.props}));
    }))return;
    const group = field.group ?? '属性';
    if (field.path === 'scrollTarget' || field.path.startsWith('nav') && field.path !== 'navigation') {
      const targets = Object.values(activeDoc.nodes).filter(n => n.id !== selected?.id &&
        (field.path === 'scrollTarget' ? String(n.props.viewport).startsWith('scroll') :
          registry.get(n.type)?.fields.some(f => f.path === 'interactable')));
      field = { ...field,options:[{value:'',label:'无'}, ...targets.map(n => ({value:n.id,label:n.name+' · '+n.id}))] };
    }
    groups.set(group, [...(groups.get(group) ?? []), field]);
  });
  const flowParent = selected && managedByParent(activeDoc,selected) ? activeDoc.nodes[selected.parentId!] : undefined;
  const selectedResolved = selected ? resolveUiNode(activeDoc, selected) : undefined; const selectedParentRect = selected ? getUiLayoutParentRect(activeDoc, selected) : undefined;
  const margins = selectedResolved && selectedParentRect ? { left: selectedResolved.layout.x - selectedParentRect.x, right: selectedParentRect.x + selectedParentRect.width - selectedResolved.layout.x - selectedResolved.layout.width, top: selectedResolved.layout.y - selectedParentRect.y, bottom: selectedParentRect.y + selectedParentRect.height - selectedResolved.layout.y - selectedResolved.layout.height } : undefined;
  const problems=diagnose(preset,type=>registry.get(type),publicPaths);
  const sectionProps = (id: string, defaultOpen: boolean) => ({
    id: `ui-inspector-${id}`, open: workspace.sections[id] ?? defaultOpen,
    onOpenChange: (open: boolean) => setWorkspace(current => ({ ...current, sections: { ...current.sections, [id]: open } })),
  });
  const commonOpacity = chosenNodes.length && chosenNodes.every(node => node.opacity === chosenNodes[0].opacity) ? chosenNodes[0].opacity : '';
  const patchSelection = (mutation: (node: UiNode) => void) => { activeStore.mutate('修改选区共同属性', draft => { chosenNodes.forEach(node => { if (!resolveUiNode(draft, node.id)?.locked) mutation(draft.nodes[node.id]); }); }); refresh(); };
  const missingNodes = Object.values(preset.nodes).filter(node => !registry.get(node.type)?.component);
  const missingTypes = [...new Set(missingNodes.map(node => node.type))].sort();
  const issues = [...problems].flatMap(([nodeId,list])=>list.map(message=>({nodeId,message})));
  const hasDialogueNodes = Object.values(preset.nodes).some(node => ['dialogue-box', 'dialogue-actions'].includes(node.type)
    || Object.values(node.bindings ?? {}).some(binding => binding.source.startsWith('dialogue.')));
  const dialogueIssues = hasDialogueNodes ? getDialogueUiIssues(preset, true) : [];
  const dialogueStatus = hasDialogueNodes ? (dialogueIssues.join('；') || '对话 UI 支持正文和选项') : '';
  function changeCss(id:string,value:string){
    if(!activeStore || !activeDoc?.nodes[id] || resolveUiNode(activeDoc,id)?.locked)return;
    activeStore.updateNode(id,'编辑 CSS 样式',node=>{
      if(value)node.cssText=value;
      else delete node.cssText;
    });
    refresh();
  }
  function closeCssWindow(){
    const field=document.querySelector<HTMLTextAreaElement>('.ui-node-css-large .ui-node-css > textarea');
    if(field && selected && selected===cssTarget && visibleSelection.length===1){
      cssCursor.current={nodeId:selected.id,start:field.selectionStart,end:field.selectionEnd,scroll:field.scrollTop};
    }
    setCssWindow(null);
  }
  const treeDoc=liveDoc??preset
  const inspected=editMode ? selected : live?.view.document.nodes[runtimeId]
  const demo=[...live?.scripts?.scripts.values()??[]].find(s=>s instanceof UIPreviewScript)
  const sources=mounts(preset).flatMap(m=>m.enabled===false?[]:(catalog.info[m.id]?.members??[]).filter(f=>['computed','input','state','property'].includes(f.kind)).map(f=>m.id+'.'+f.name))
  return <><datalist id="script-fields">{sources.map(key=><option key={key} value={key}/>)}</datalist><UiPreviewWorkbench workspace={workspace} onWorkspaceChange={setWorkspace}
    scripts={{onPause:setSelectTool,multi:visibleSelection.length>1,info:catalog.info,reload:()=>reloadScripts(v=>v+1),doc:preset,store,selected:inspected,live,refresh,restart:reset,running:!editMode,
      play:()=>{setRuntimeIds([]);setEditMode(v=>!v);if(editMode&&preset.metadata?.runtime==='dynamic-demo')setWorkspace(w=>({...w,leftOpen:true}))}}}
    selectRoot={()=>editMode?setSelectedIds([]):setRuntimeIds([])}
    documentBar={<>

      <button onClick={()=>setTool('history')}>历史</button>
      <button onClick={()=>setTool('compare')}>多分辨率{Object.keys(mock[activeKey]??{}).length?' · 模拟中':''}</button>
      {tool==='history'&&<HistoryPanel store={store} close={()=>setTool('')}/>}
      {tool==='arrange'&&<Arrangement ids={selectedIds} store={store} close={()=>setTool('')}/>}
      {tool==='compare'&&<Compare background={background} doc={preset} registry={registry} mode={previewDisplayMode} selected={selectedId} select={id=>setSelectedIds([id])} context={runtimeContext} overrides={mock[activeKey]??{}} apply={v=>{setMock(old=>({...old,[activeKey]:v}));setEditMode(false)}} close={()=>setTool('')}/>}
      <button onClick={()=>setTool('library')}>预设管理</button><button onClick={()=>setTool('assets')}>资源</button>
      {tool==='library'&&<Library stores={stores} active={activeKey} open={switchPreset} create={registerPreset} close={()=>setTool('')} registry={registry} recent={recent}/>}
      {tool==='transfer'&&<Migrate stores={stores} active={activeKey} open={switchPreset} close={()=>setTool('')} ids={transferIds}/>}
      {tool==='assets'&&<Assets doc={preset} store={store} selected={editMode?selected:undefined} close={()=>setTool('')} add={props=>{
        const entry=registry.get('image');if(entry)addNode({...entry,label:String(props.spriteName||entry.label),createDefaultProps:()=>({...entry.createDefaultProps(),...props})},null);
      }}/>}
      <div className="ui-preset-tabs">{tabs.map(k=><div key={k}><button aria-pressed={activeKey===k} title={k} onClick={()=>switchPreset(k)}>{stores.get(k)?.dirty?'● ':''}{stores.get(k)?.getDocument().name}</button>
        {tabs.length>1&&<button aria-label={'关闭标签 '+k} onClick={()=>{if(k===activeKey)switchPreset(tabs.find(v=>v!==k)!);setTabs(old=>old.filter(v=>v!==k));}}>×</button>}</div>)}</div>
      {renameId && treeDoc.nodes[renameId] && <Rename key={renameId} name={treeDoc.nodes[renameId].name} close={()=>setRenameId('')} save={name=>{
        if(live)live.tree.writeField(renameId,'name',name)
        else if(editMode)store.updateNode(renameId,'重命名节点',n=>{n.name=name;})
      }}/>}<strong className="ui-current-preset" title={activeKey}>{preset.name}</strong><span className={dirty ? 'ui-dirty' : 'ui-saved'}>{dirty ? '● 未保存' : '✓ 已保存'}</span></>}
    objects={<UiObjectTree key={activeKey} doc={treeDoc} live={live} selected={visibleSelection} select={changeSelection}
      expanded={live?runtimeExpanded:expandedUiIds} expand={live?setRuntimeExpanded:setExpandedUiIds}
      scope={scope} muted={muted} problems={problems} label={type=>registry.get(type)?.label}
      menu={openAddMenu} rename={setRenameId} move={moveHierarchyNodes} toggle={(id,field)=>{
        const next=!treeDoc.nodes[id][field]
        if(live){
          if(field==='locked')live.tree.setLocked(id,next)
          else live.tree.writeField(id,'visible',next)
        }else if(editMode)store.updateNode(id,field==='locked'?'切换锁定':'切换可见性',node=>{node[field]=next})
      }}/>}
    inspectorKey={activeKey+'|'+(editMode?visibleSelection.join('|'):'live:'+runtimeId)} inspector={!!selected && <div style={{display:'contents'}} onContextMenu={e=>{
      const target=(e.target as Element).closest('.editor-inspector-section-heading')?.querySelector('strong')?.textContent;
      if(target==='条件与数据绑定')geometryMenu(e,'数据绑定',chosenNodes,patchSelection);
      if(target==='布局'||target==='变换'||target==='数据绑定')geometryMenu(e,target,chosenNodes,patchSelection);
    }}>{live&&previewEditor&&<PreviewNode selected={selected.id} editor={previewEditor} store={store} session={live} refresh={refresh}/>}<InspectorPanel className="preview-inspector" eyebrow="INSPECTOR" title={selected ? definition?.label ?? selected.type : '对象属性'} action={<button aria-label="收起属性面板" onClick={() => setWorkspace(current => ({ ...current, rightOpen: false }))}>›</button>} status={selected ? (selectedResolved?.locked ? '已锁定' : '可编辑') : undefined}>{selected ? (
      <SharedFields key={activeKey+editMode+visibleSelection.join('|')} nodes={chosenNodes} groups={groups}
    disabled={chosenNodes.every(n=>resolveUiNode(activeDoc,n)?.locked)} patch={patchSelection} set={setProp}
    isBound={(n,f)=>!!n.bindings?.["prop:"+f.path]||!!registry.get(n.type)?.bindableFields?.some(b=>b.propertyPath===f.path&&n.bindings?.[b.key])}
    defaults={n=>registry.get(n.type)?.createDefaultProps()??{}} section={sectionProps}
    extra={<SliceEditor src={String(values.src??'')} values={values} apply={cuts=>patchSelection(n=>Object.assign(n.props,cuts))}/>}
    render={(field,mixed,update,relative)=><>
      <PropertyControl defaults={definition?.createDefaultProps()??{}} field={field} node={selected} mixed={mixed} update={update} relative={relative}/>
      {live&&previewEditor?<PreviewFieldStatus session={live} editor={previewEditor} nodes={chosenNodes} path={field.path} binding={definition?.bindableFields?.find(b=>b.propertyPath===field.path)?.key}/>:chosenNodes.some(n=>registry.get(n.type)?.bindableFields?.some(f=>f.propertyPath===field.path&&n.bindings?.[f.key]))&&<small className="ui-binding-hint">已绑定，预览优先显示绑定值</small>}
    </>}>
    {({content, legacy, layout, settings, contentMenu}) => chosenNodes.length > 1 ? (
 <><InspectorSection title="多选操作与共同属性" subtitle={chosenNodes.length+' 个对象'} {...sectionProps('multi',true)}><div className="ui-multi-inspector"><p className="hint">共同操作仅影响未锁定对象。</p><div className="ui-wrap-actions">{([['left', '左对齐'], ['center-x', '水平居中'], ['right', '右对齐'], ['top', '顶对齐'], ['center-y', '垂直居中'], ['bottom', '底对齐']] as const).map(([mode, label]) => <button key={mode} onClick={() => alignSelection(mode)}>{label}</button>)}{editMode&&<button onClick={()=>groupSelection()}>成组</button>}</div><MultiGeometry nodes={chosenNodes} store={activeStore}/><div className="ui-wrap-actions"><button onClick={() => patchSelection(node => { node.visible = true; })}>显示选区</button><button onClick={() => patchSelection(node => { node.visible = false; })}>隐藏选区</button></div><NumberField label="透明度（多个值时留空）" value={commonOpacity} min={0} max={1} step={.05} onChange={value => patchSelection(node => { node.opacity = clamp(value, 0, 1); })} relative={s=>patchSelection(n=>{n.opacity=clamp(expression(s,n.opacity)??n.opacity,0,1);})}/></div></InspectorSection>
      {content && <div onContextMenu={contentMenu}><InspectorSection title="内容" {...sectionProps("content",true)}>{content}</InspectorSection></div>}
      {layout && <InspectorSection title="布局" {...sectionProps("layout",true)}>{layout}</InspectorSection>}
      {settings && <InspectorSection title="组件设置" {...sectionProps("settings",false)}>{settings}</InspectorSection>}
      {legacy && <InspectorSection title="传统样式" defaultOpen={false}>{legacy}</InspectorSection>}
    </>) : <>
      <InspectorSection title="节点信息" subtitle={selected.name} {...sectionProps('nodeInfo', false)}>
      <section className="inspector-title"><div><span>{definition?.label ?? '缺少 Definition'}</span><h2>{selected.name}</h2><p className="ui-parent-path">{selected.parentId ? activeDoc.nodes[selected.parentId]?.name : activeDoc.name} / {selected.name}</p></div><div className="tiny-actions"><button onClick={() => updateNode('切换可见性', (node) => { node.visible = !node.visible; })}>{selected.visible ? '隐藏' : '显示'}</button><button onClick={() => updateNode('切换锁定', (node) => { node.locked = !node.locked; })}>{selected.locked ? '解锁' : '锁定'}</button></div></section>
<label className="text-field"><span>节点名称</span><input value={selected.name} onChange={(event) => updateNode('重命名节点', (node) => { node.name = event.target.value; })} /></label><label className="select-field"><span>父节点</span><select aria-label="父节点" value={selected.parentId ?? ''} disabled={!!live?.view.items.has(selected.id)||selectedResolved?.locked} onChange={event => {
        const parentId = event.target.value || null;
        activeStore.mutate('修改父节点', draft => reparentUiNode(draft, selected.id, parentId, keepWorldPosition));
        if (parentId) (live?setRuntimeExpanded:setExpandedUiIds)(current => new Set([...current, parentId])); refresh();
      }}><option value="">画布根节点</option>{Object.values(activeDoc.nodes).filter(node => node.id === selected.parentId || canReparentUiNode(activeDoc, selected.id, node.id)).map(node => <option key={node.id} value={node.id}>{node.name} · {node.id}</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={keepWorldPosition} onChange={event => setKeepWorldPosition(event.target.checked)} />换父级时保持画布位置</label><p className="hint">坐标相对于父节点；父节点移动时子节点跟随，调整父节点尺寸时按子节点锚点布局。</p>
        <label className="text-field"><span>节点注释</span>
          <textarea aria-label="节点注释" rows={2} value={selected.note ?? ''}
            onChange={event => updateNode('修改节点备注', node => { node.note = event.target.value; })}/>
        </label>
<label className="text-field"><span>节点 ID</span><input value={selected.id} readOnly /></label><label className="text-field"><span>组件类型</span><input value={selected.type} readOnly /></label><p className="hint">组件版本 {selected.definitionVersion} · UI Document V2</p>
      <section className="danger-row"><button onClick={() => {
        if(live?.scripts){setRuntimeIds([live.scripts.instantiate(live.scripts.requireNode(selected.id)).id]);return} if(live)return; let id = ''; activeStore.mutate('复制节点及子树', draft => { id = duplicateUiSubtree(draft, selected.id); }); setSelectedIds([id]); refresh();
      }}>复制节点及子树</button><button className="danger" disabled={!!live?.view.items.has(selected.id)||!canRemoveUiNodes(activeDoc, [selected.id])} onClick={() => { if(live)live.tree.removeNode(selected.id);else removeSelection([selected.id]); }}>删除节点</button></section>
      </InspectorSection>
      {problems.get(selected.id)?.map(msg=><p className="hint" key={msg}>{msg}</p>)}
      {!definition ? <section className="panel"><h3>缺少组件定义</h3><p>类型 <code>{selected.type}</code> 当前未注册。原始参数会被保留，仍可移动或删除此节点。</p></section> : null}
      {content && <div onContextMenu={contentMenu}><InspectorSection title="内容" {...sectionProps("content",true)}>{content}</InspectorSection></div>}
      <InspectorSection title="CSS 样式" subtitle={selected.cssText ? '局部覆盖' : '当前节点'} {...sectionProps('cssText',true)}>
        {cssOpen ? <div className="ui-css-summary">
          <span>{pinned?'浮窗已固定 · '+pinned.name:'正在浮窗中编辑'}</span>
          <button type="button" onClick={closeCssWindow}>返回侧栏</button>
        </div> : <NodeCssEditor canvas={canvasShellRef} nodeId={selected.id} key={activeDoc.presetKey + ':' + selected.id}
          value={selected.cssText ?? ''} locked={!!selectedResolved?.locked} cursor={cssCursor}
          expand={()=>setCssWindow({preset:activeKey,pin:''})} change={value=>changeCss(selected.id,value)}/>}
        {legacy && <InspectorSection title="传统样式" subtitle="组件原有外观属性" defaultOpen={false}>{legacy}</InspectorSection>}
      </InspectorSection>
      <InspectorSection title="布局" subtitle={selectedResolved ? `${Math.round(selectedResolved.layout.width)} × ${Math.round(selectedResolved.layout.height)} · ${selected.layout.mode === 'absolute' ? '父级相对' : '锚点布局'}` : undefined} {...sectionProps('layout', true)}>
      {(canConvertFlow(selected) || (selected.parentId && isFlow(activeDoc.nodes[selected.parentId]))) && (
        <InspectorSection title="布局转换与约束" {...sectionProps('flow',false)}>
      <FlowInspector node={selected} store={activeStore} grid={flowParent?.props.flow==='grid'} managed={!!flowParent} locked={!!selectedResolved?.locked}/>
      {selected.parentId && isFlow(activeDoc.nodes[selected.parentId]) && <section>
        <label className="checkbox-field"><input type="checkbox" checked={!!selected.props.ignoreLayout}
          onChange={event => updateNode('切换自动排列', n => { n.props.ignoreLayout = event.target.checked; })}/>脱离父级自动布局</label>
        {managedByParent(activeDoc,selected) && <p className="hint">位置由父级排列决定。在层级树拖动可调整顺序。网格尺寸由父级格宽、格高决定。</p>}
      </section>}
        </InspectorSection>
      )}
        {flowParent && selectedResolved ? <div className="control-grid">
          {flowParent.props.flow !== 'grid' && <>
            {!(flowParent.props.flow === 'vertical' && flowParent.props.stretchCross) && !selected.props.fitWidth &&
              <NumberField label="宽度" min={8} value={selectedResolved.layout.width} onChange={value => changeDimension('width', value)} />}
            {!(flowParent.props.flow === 'horizontal' && flowParent.props.stretchCross) && !selected.props.fitHeight &&
              <NumberField label="高度" min={8} value={selectedResolved.layout.height} onChange={value => changeDimension('height', value)} />}
          </>}
        </div> : <><div className="panel-heading"><span>相对位置与尺寸</span><button onClick={() => { activeStore.mutate('切换布局模式', (draft) => { const node = draft.nodes[selected.id]; if (!node) return; if (node.layout.mode === 'absolute') convertUiNodeToRectTransform(draft, node); else convertUiNodeToAbsolute(draft, node); }); refresh(); }}>{selected.layout.mode === 'absolute' ? '启用锚点' : '转绝对布局'}</button></div>
        {selected.layout.mode === 'absolute' ? <div className="control-grid"><NumberField label="相对 X" value={selected.layout.x} onChange={(value) => updateNode('修改 X', (node) => { if (node.layout.mode === 'absolute') node.layout.x = value; })} /><NumberField label="相对 Y" value={selected.layout.y} onChange={(value) => updateNode('修改 Y', (node) => { if (node.layout.mode === 'absolute') node.layout.y = value; })} /><NumberField label="宽度" value={selected.layout.width} min={8} onChange={(value) => changeDimension('width',value)} /><NumberField label="高度" value={selected.layout.height} min={8} onChange={(value) => changeDimension('height',value)} /></div> : <>
          <div className="ui-wrap-actions"><button aria-pressed={anchors} onClick={()=>setAnchors(!anchors)}>{anchors?'关闭锚点工具':'画布编辑锚点'}</button>
          {(['位置','边缘'] as const).map(kind=><button key={kind} disabled={!!selectedResolved?.locked} onClick={()=>activeStore.mutate('根据'+kind+'推导锚点',d=>{
           const n=d.nodes[selected.id],r=resolveUiNode(d,n)!.layout,p=getUiLayoutParentRect(d,n)!;
           const pivot=n.layout.mode==='rect-transform'?n.layout.pivot:{x:.5,y:.5};
           const at=(x:number,y:number)=>({x:clamp((r.x-p.x+x*r.width)/p.width,0,1),y:clamp((r.y-p.y+y*r.height)/p.height,0,1)});
           if(kind==='边缘')applyUiAnchorPreset(d,n,at(0,0),at(1,1));else applyUiAnchorPreset(d,n,at(pivot.x,pivot.y));
          })}>{kind}转锚点</button>)}</div>
          <div className="anchor-presets">{anchorPresets.map(([label, minX, minY, maxX, maxY]) => <button key={label} title={label} onClick={() => { activeStore.mutate(`锚点预设：${label}`, (draft) => { const node = draft.nodes[selected.id]; if (node) applyUiAnchorPreset(draft, node, { x: minX, y: minY }, { x: maxX, y: maxY }); }); refresh(); }}>{label}</button>)}</div>
          <InspectorSection title="自定义锚点" subtitle="0–1 比例" {...sectionProps('anchors', false)}>          <p className="hint">锚点使用父节点宽高的 0–1 比例。位置是自身轴心相对锚点的像素偏移；尺寸 Δ 是拉伸后的增减量。</p>
          <div className="control-grid">{(['anchorMin', 'anchorMax'] as const).flatMap(key => (['x', 'y'] as const).map(axis => <NumberField key={`${key}-${axis}`} label={`${key === 'anchorMin' ? '锚点起点' : '锚点终点'} ${axis.toUpperCase()}`} value={selected.layout.mode === 'rect-transform' ? selected.layout[key][axis] : 0} min={0} max={1} step={.05} onChange={value => { activeStore.mutate('修改锚点范围', draft => { const node = draft.nodes[selected.id]; if (node.layout.mode !== 'rect-transform') return; const world = resolveUiNode(draft, node)?.layout; node.layout[key][axis] = clamp(value, 0, 1); if (key === 'anchorMin') node.layout.anchorMax[axis] = Math.max(node.layout.anchorMax[axis], node.layout.anchorMin[axis]); else node.layout.anchorMin[axis] = Math.min(node.layout.anchorMin[axis], node.layout.anchorMax[axis]); if (world) setUiNodeWorldRect(draft, node, world); }); refresh(); }} />))}</div>
          </InspectorSection>
          <label className="select-field"><span>根节点参考区域</span><select disabled={Boolean(selected.parentId)} value={selected.layout.relativeTo} onChange={(event) => { const relativeTo = event.target.value === 'safe-area' ? 'safe-area' : 'parent'; activeStore.mutate('修改参考区域', draft => { const node = draft.nodes[selected.id]; if (node.layout.mode !== 'rect-transform') return; const world = resolveUiNode(draft, node)?.layout; node.layout.relativeTo = relativeTo; if (world) setUiNodeWorldRect(draft, node, world); }); refresh(); }}><option value="parent">画布 / 父节点</option><option value="safe-area">安全区域</option></select></label>
          <div className="control-grid"> {(['x','y'] as const).map(axis=>{
 const l=selected.layout;
 if(l.mode!=='rect-transform'||l.anchorMin[axis]!==l.anchorMax[axis])return null;
 return <React.Fragment key={axis}><NumberField label={'位置 '+axis.toUpperCase()} value={l.anchoredPosition[axis]} onChange={v=>updateNode('修改位置',n=>{if(n.layout.mode==='rect-transform')n.layout.anchoredPosition[axis]=v})}/>
 <NumberField label={axis==='x'?'宽度':'高度'} min={8} value={l.sizeDelta[axis]} onChange={v=>changeDimension(axis==='x'?'width':'height',v)}/></React.Fragment>
 })}<NumberField label="Pivot X" value={selected.layout.pivot.x} min={0} max={1} step={.05} onChange={(value) => activeStore.mutate('修改轴心',d=>{const n=d.nodes[selected.id],r=resolveUiNode(d,n)!.layout;if(n.layout.mode==='rect-transform'){n.layout.pivot.x=value;setUiNodeWorldRect(d,n,pivotRect(activeDoc,selected,r,n.layout.pivot))}})} /><NumberField label="Pivot Y" value={selected.layout.pivot.y} min={0} max={1} step={.05} onChange={(value) => activeStore.mutate('修改轴心',d=>{const n=d.nodes[selected.id],r=resolveUiNode(d,n)!.layout;if(n.layout.mode==='rect-transform'){n.layout.pivot.y=value;setUiNodeWorldRect(d,n,pivotRect(activeDoc,selected,r,n.layout.pivot))}})} /></div>
          {margins && (selected.layout.anchorMin.x !== selected.layout.anchorMax.x || selected.layout.anchorMin.y !== selected.layout.anchorMax.y) ? <><h3 className="subheading">拉伸边距</h3><div className="control-grid">{selected.layout.anchorMin.x !== selected.layout.anchorMax.x ? <><NumberField label="左" value={Math.round(margins.left)} onChange={(value) => updateMargin('left', value)} /><NumberField label="右" value={Math.round(margins.right)} onChange={(value) => updateMargin('right', value)} /></> : null}{selected.layout.anchorMin.y !== selected.layout.anchorMax.y ? <><NumberField label="上" value={Math.round(margins.top)} onChange={(value) => updateMargin('top', value)} /><NumberField label="下" value={Math.round(margins.bottom)} onChange={(value) => updateMargin('bottom', value)} /></> : null}</div></> : null}
        </>}
        </>}
        <div className="control-grid"><NumberField label="层级" value={selected.layout.zIndex} onChange={(value) => updateNode('修改层级', (node) => { node.layout.zIndex = value; })} /><NumberField label="透明度" value={selected.opacity} min={0} max={1} step={.05} onChange={(value) => updateNode('修改透明度', (node) => { node.opacity = clamp(value, 0, 1); })} /></div>
        {layout}
      {selected.props.viewport && String(selected.props.viewport).startsWith('scroll') &&
        ((selected.props.fitHeight && selected.props.viewport !== 'scrollX') || (selected.props.fitWidth && selected.props.viewport !== 'scrollY')) ?
        <p className="hint">滚动方向开启了内容自适应。若要在固定窗口内滚动，请关闭对应方向的自适应。</p> : null}
      </InspectorSection>
      <InspectorSection title="变换" {...sectionProps('transform', false)}>
        <div className="control-grid">
          <NumberField label="旋转（度）" value={Number(selected.props.uiRotation ?? 0)} onChange={v => updateNode('旋转',n => { n.props.uiRotation = v; })} />
          {(['X','Y'] as const).map(axis => <NumberField key={axis} label={'缩放 '+axis} min={.01} step={.05} value={Number(selected.props['uiScale'+axis] ?? 1)} onChange={v => updateNode('缩放',n => { n.props['uiScale'+axis] = Math.max(.01,v); })} />)}
          {Object.entries({uiFlipX:'水平翻转',uiFlipY:'垂直翻转',uiLockAspect:'锁定宽高比',clickThrough:'点击穿透'}).map(([key,label]) =>
            <label key={key} className="checkbox-field"><input type="checkbox" checked={!!selected.props[key]} onChange={e => updateNode(label,n => { n.props[key] = e.target.checked; })}/>{label}</label>)}
        </div>
      </InspectorSection>
      {settings && <InspectorSection title="组件设置" {...sectionProps("settings",false)}>{settings}</InspectorSection>}
      <InspectorSection title="条件与数据绑定" subtitle={`${Object.keys(selected.bindings ?? {}).length} 项`} {...sectionProps('bindings', true)}>
      <RuntimeFields items={live?.view.items} scripts={catalog.info} section={sectionProps} key={selected.id} doc={live?.tree.source??activeDoc} node={selected} store={activeStore} definition={definition} locked={!!selectedResolved?.locked}/>
{editMode&&catalog.entries.length>0 && <label className="checkbox-field"><input type="checkbox" checked={editScripts} onChange={e=>enableEditScripts(e.target.checked)}/>使用编辑模式脚本数据</label>}<UiBindingEditor preview={!!live} store={activeStore} document={activeDoc} node={selected} definition={definition} runtimeContext={live?.view.values??runtimeContext} onChanged={refresh} /></InspectorSection>
    </>}
    </SharedFields>) : null}</InspectorPanel></div>}
    documentSettings={<>      <section className="panel"><div className="panel-heading"><span>界面预设</span><strong>{stores.size}</strong></div><p className="hint">“保存全部”写入 config/uiPreviewPresets/，每个预设独立保存为 JSON 文件。</p>

        <label className="select-field"><span>当前预设</span><select aria-label="当前预设" value={activeKey} onChange={event => switchPreset(event.target.value)}>{[...stores].filter(([key,item])=>key===activeKey||!item.getDocument().metadata?.archived).map(([key, item]) => <option key={key} value={key}>{item.getDocument().name} · {key}{item.dirty ? ' · 未保存' : ''}</option>)}</select></label>
        <label className="text-field"><span>预设名称</span><input aria-label="预设名称" value={preset.name} onChange={(event) => { store.mutate('重命名预设', (draft) => { draft.name = event.target.value; }); refresh(); }} /></label>
        <details className="ui-preset-create"><summary>新建预设</summary><div className="new-preset"><label className="text-field"><span>预设 Key</span><input value={newKey} onChange={(event) => setNewKey(event.target.value)} aria-label="新预设 Key" /></label><label className="text-field"><span>预设名称</span><input value={newName} onChange={(event) => setNewName(event.target.value)} aria-label="新预设名称" /></label><label className="select-field"><span>初始模板</span><select value={template} onChange={e => setTemplate(e.target.value)}>
            <option value="blank">空白画布</option><option value="dialogue">对话界面</option>
          </select></label>
          {template === 'blank' && <>
            <NumberField label="参考宽度" min={320} value={size.width} onChange={width => setSize({ ...size, width:Math.max(320,width) })} />
            <NumberField label="参考高度" min={180} value={size.height} onChange={height => setSize({ ...size, height:Math.max(180,height) })} />
          </>}
          <button onClick={createPreset}>创建新预设</button></div></details>
      </section>
      <section className="panel"><div className="panel-heading"><span>玩家可视区域与安全区</span><strong>{preset.canvas.width}×{preset.canvas.height}</strong></div><div className="control-grid">
        <NumberField label="可视区宽" value={preset.canvas.width} min={320} onChange={(value) => { store.mutate('修改画布宽度', (draft) => { draft.canvas.width = Math.max(320, value); }); refresh(); }} />
        <NumberField label="可视区高" value={preset.canvas.height} min={180} onChange={(value) => { store.mutate('修改画布高度', (draft) => { draft.canvas.height = Math.max(180, value); }); refresh(); }} />
        {(['top', 'right', 'bottom', 'left'] as const).map((side) => <NumberField key={side} label={{ top: '安全区上', right: '安全区右', bottom: '安全区下', left: '安全区左' }[side]} value={preset.canvas.safeArea?.[side] ?? 0} min={0} onChange={(value) => { store.mutate('修改安全区域', (draft) => { draft.canvas.safeArea ??= { top: 0, right: 0, bottom: 0, left: 0 }; draft.canvas.safeArea[side] = Math.max(0, value); }); refresh(); }} />)}
      </div></section>
</>}
    viewSettings={<><section className="panel"><h2>运行时视口预览</h2>
      <label className="select-field"><span>预览尺寸</span><select value={previewSize} onChange={event => {
        setPreviewSize(event.target.value); setAutoFit(true);
        if (event.target.value) setEditMode(false);
      }}>
        <option value="">设计画布</option>
        {runtimePreviewSizes.map(size => <option key={previewSizeKey(size)} value={previewSizeKey(size)}>{size.width} × {size.height}</option>)}
      </select></label>
      <label className="select-field"><span>展示模式</span><select value={previewDisplayMode}
        onChange={event => setPreviewDisplayMode(event.target.value === 'fit' ? 'fit' : 'viewport')}>
        <option value="viewport">随视口布局</option><option value="fit">整体适应</option>
      </select></label>
    </section><section className="panel"><h2>智能吸附</h2>
 {Object.entries({edge:'边缘、内边距和安全区',center:'中心',equal:'等间距',size:'相同尺寸'}).map(([k,v])=><label key={k} className="checkbox-field"><input type="checkbox" checked={smart.includes(k)} onChange={()=>setSmart(old=>old.includes(k)?old.filter(i=>i!==k):[...old,k])}/>{v}</label>)}
 <p className="hint">拖动时按 Shift 暂停吸附。编辑时单选后按 Alt 测量，预览时按住 Alt 临时选择。</p>
 <h2>视图辅助</h2><label className="checkbox-field"><input type="checkbox" checked={workspace.referenceFrameVisible} onChange={event => setWorkspace(current => ({ ...current, referenceFrameVisible: event.target.checked }))} />显示玩家可视区域参考框</label><p className="hint">绿色边框仅标示玩家可见范围，不限制工作区。可以在框外放置、选中、拖动 UI；中键或空格拖动可平移工作区。</p><label className="checkbox-field"><input type="checkbox" checked={showGrid} onChange={event => setShowGrid(event.target.checked)} />显示网格</label><label className="checkbox-field"><input type="checkbox" checked={snapToGrid} onChange={event => setSnapToGrid(event.target.checked)} />拖动吸附网格</label><p className="hint">侧栏宽度可拖动分隔条调整，也可用方向键调整；双击恢复默认宽度。折叠状态与侧栏布局保存在本机，不写入界面预设。</p><button onClick={() => setWorkspace(current => ({ ...current, sections: {} }))}>恢复默认属性分组</button><h3>当前渲染方式</h3><p>{editMode ? 'React 组件编辑' : 'React 组件预览'}</p><p className="hint">编辑和预览共用真实 React 组件。预览时用「选择」调整节点，用「交互」操作界面。</p></section></>}
    previewStatus={demo?.resetLabel&&<><span>{demo.status}</span><button onClick={reset}>{demo.resetLabel}</button></>}
    status={<span className={isError ? 'is-error' : ''}>{message} · {chosenNodes.length} 项选择 · {preset.canvas.width} × {preset.canvas.height}{dialogueStatus && ` · ${dialogueStatus}`}</span>}
    issues={live?[...issues,...live.view.warnings.map(message=>({nodeId:'',message}))]:[...issues,...catalog.errors.map(message=>({nodeId:'',message}))]} onIssueSelect={issue => { if(!issue.nodeId)return;setSelectedIds([issue.nodeId]); setWorkspace(current => ({ ...current, rightOpen: true, sections: { ...current.sections, nodeInfo: true } })); requestAnimationFrame(() => window.document.getElementById('ui-inspector-nodeInfo')?.scrollIntoView({ block: 'nearest' })); }}
  >{transport=><main className="preview-stage"><div className="stage-toolbar"><div><strong>{preset.name}</strong><span>{preset.presetKey}</span>{dirty ? <em>● 未保存</em> : <em className="is-saved">✓ 已保存</em>}</div>{transport}<div className="toolbar-actions">
      <button disabled={!editMode||!history.canUndo} onClick={() => { store.undo(); refresh(); }}>撤销</button><button disabled={!editMode||!history.canRedo} onClick={() => { store.redo(); refresh(); }}>重做</button><button title="Ctrl+S" disabled={saving||!store.dirty} onClick={()=>void save(true)}>保存当前</button><button title="Ctrl+Shift+S" className="save-button" disabled={saving} onClick={() => void save()}>{saving ? '保存中…' : '保存全部'}</button>
    </div></div>
      <div ref={canvasShellRef} className="canvas-shell"
        onDragOver={e=>{if(editMode&&e.dataTransfer.types.includes('application/x-ui-image'))e.preventDefault();}}
        onDrop={e=>{
          const src=e.dataTransfer.getData('application/x-ui-image');
          if(adjusting||!src||!editMode||!publicPaths.has(normalizedPath(src)))return;
          e.preventDefault();setTool('');
          const id=(e.target as Element).closest<HTMLElement>('[data-ui-node]')?.dataset.uiNode;
          if(id&&preset.nodes[id]?.type==='image'&&!resolveUiNode(preset,id)?.locked&&!e.shiftKey){
            store.updateNode(id,'替换图片',n=>{n.props.src=src;delete n.props.sourceRect;delete n.props.spriteName;});setSelectedIds([id]);return;
          }
          const frame=e.currentTarget.querySelector('.ui-react-editor')?.getBoundingClientRect();
          const entry=registry.get('image');
          if(frame&&entry)addNode({...entry,createDefaultProps:()=>({...entry.createDefaultProps(),src})},null,
            {x:(e.clientX-frame.left)/viewport.zoom,y:(e.clientY-frame.top)/viewport.zoom});
        }}>
        {missingTypes.length > 0 && <MissingPrefabWarning key={JSON.stringify([activeKey, missingTypes])} types={missingTypes} />}
        <div className="viewport-toolbar">{live&&<div className="preview-tools" role="group" aria-label="画布工具"><button aria-pressed={picking} title="选择和调整节点，按住 Alt 临时选择" onClick={()=>setSelectTool(true)}>↖ 选择</button><button aria-pressed={!picking} title="操作预览中的 UI" onClick={()=>setSelectTool(false)}>交互</button></div>}<button onClick={() => { setAutoFit(false); setViewport((current) => ({ ...current, zoom: clamp(current.zoom / 1.2, .1, 3) })); }}>−</button><button onClick={() => { setAutoFit(false); setViewport({ zoom: 1, panX: 0, panY: 0 }); }}>{Math.round(viewport.zoom * 100)}%</button><button onClick={() => { setAutoFit(false); setViewport((current) => ({ ...current, zoom: clamp(current.zoom * 1.2, .1, 3) })); }}>＋</button><button aria-pressed={autoFit} onClick={() => setAutoFit(true)}>适应参考框</button><button onClick={showActualResolution} title="按屏幕实际像素显示参考框，自动补偿系统和浏览器缩放；超出工作区时可拖动查看。">按实际分辨率</button>
        {editMode && <button aria-pressed={adjusting} title="调整玩家可视区域 (V)" onClick={()=>setAdjusting(!adjusting)}>
          {adjusting?'完成调整':'调整可视区域'}
        </button>}
        {adjusting && editMode && <select aria-label="可视区比例" value="" onChange={e=>{
          if(e.target.value){changeFrame(presetSize(preset.canvas,e.target.value));setAutoFit(true);}
          e.target.blur();
        }}>
          <option value="">自由 / 自定义</option>
          {ratios.map(r=><option key={r}>{r}</option>)}
        </select>}
        {!adjusting && <BackgroundPicker value={background} change={next=>{setBackground(next);setMessage(next.mode==='custom'?'预览背景 · '+next.image?.name:'已切换画布背景');setIsError(false)}} warn={message=>{setMessage(message);setIsError(true)}}/>}
        {editMode&&!adjusting&&selectedIds.length>0&&<button onClick={()=>setTool('arrange')}>对齐与分布</button>}
 {editMode&&selectedIds.length>1&&<button onClick={()=>groupSelection()}>成组</button>}
 {editMode&&muted.length>0&&<button onClick={()=>toggleHidden([],null)}>恢复暂隐 ({muted.length})</button>}
 {scope&&<button title='Esc 返回上一级' onClick={exitIsolation}>退出隔离 · {preset.nodes[scope]?.name}</button>}
 {editMode&&selected?.type === 'group' ? <><i /><button onClick={ungroupSelected}>取消 Group</button></> : null}</div><UiReactEditor adjusting={adjusting&&editMode} onFrameChange={changeFrame}
          onFrameReset={()=>{changeFrame(baseline.current.get(activeKey)?.canvas??size);setAutoFit(true);}}
          background={background} key={activeKey+'-'+generation} hidden={hidden} smart={smart} anchors={anchors} onAddMenu={openAddMenu} store={activeStore} document={live?.view.document??catalog.view?.document??preset} itemScopes={live?.view.items??catalog.view?.items} registry={registry} selectedIds={visibleSelection} editMode={editMode||picking} previewSession={!!live} showGrid={editMode&&showGrid} showReferenceFrame={workspace.referenceFrameVisible} snapToGrid={snapToGrid} viewport={viewport} runtimePreview={runtimePreview} onViewportChange={next => { setAutoFit(false); setViewport(next); }} onSelectionChange={changeSelection} onChanged={refresh} runtimeContext={live?.view.values??runtimeContext} onAction={(action,_value,item) => {
          if(picking||live?.scripts?.action(action,_value,item))return
          if (action) { setMessage('预览动作 · '+action); setIsError(false); }

        }} /><div className="canvas-caption"><span>{adjusting ? frameHint : editMode ? 'Alt 测距 · Shift 暂停吸附 · 右键隔离 / 暂隐' : picking?'选择 · 拖动或缩放节点 · 仅本次预览有效':'组件可直接交互 · 按住 Alt 临时选择'}</span><span>{visibleSelection.length ? `已选择 ${visibleSelection.length} 项 · ` : ''}{canvasWidth} × {canvasHeight}</span></div></div>
    </main>}</UiPreviewWorkbench>
    {cssOpen && <CssEditorWindow title={cssTarget?cssTarget.name+' · '+cssTarget.id:'未选择节点'}
      pinned={!!pinned} close={closeCssWindow}
      togglePin={cssTarget?()=>setCssWindow({preset:activeKey,pin:pinned?'':cssTarget.id}):undefined}>
      {divider=>cssTarget?<NodeCssEditor key={cssTarget.id} nodeId={cssTarget.id} canvas={canvasShellRef}
        locked={!!resolveUiNode(activeDoc,cssTarget)?.locked} value={cssTarget.cssText??''}
        cursor={cssCursor} divider={divider} change={value=>changeCss(cssTarget.id,value)}/>
        :<p className="ui-css-empty">请在画布或对象树中选择一个节点。</p>}
    </CssEditorWindow>}
    </>;
};
