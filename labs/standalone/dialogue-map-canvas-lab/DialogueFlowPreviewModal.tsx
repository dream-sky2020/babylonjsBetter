import { invalidateScripts } from '@/core/ui-script/registry';
import {createPreviewScreens} from './previewScreens';
import {usePreviewPlayback} from './usePreviewPlayback';
import type {Address} from './previewArtwork';
import { PreviewWorkspace } from './PreviewWorkspace';
import { previewArtwork, type Scene, type WriteArt } from './previewArtwork';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dialogueEntryHasChoices } from '@/core/dialogue-map/dialogueMap';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH, type DialogueEditorDocument, type DialogueMapValidationIssue } from '@/core/dialogue-map/dialogueMap.types';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import type { DialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreview.types';
import { getDialogueUiOptions } from '@/core/dialogue-preview/dialogueUiCompatibility';
import { LabViewportManager } from '@/labs/kit/labViewportManager';
import type { DialogueManagerState } from '@/labs/modules/shared/dialogue/dialogue.service';
import { createDialogueVisualLayer } from '@/labs/modules/shared/dialogue/dialogueVisualLayer';
import { createLabUiRuntime } from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import { createDialogueFlowPreviewSession, previewMemoryFields, type PreviewPrompt } from './dialogueFlowPreviewSession';
import './dialogue-flow-preview.css';

const defaultPreset = 'dialogue_test_ui';
const statusLabel: Record<DialogueManagerState['status'], string> = {
  idle: '等待播放', loading: '正在加载', playing: '播放中', ended: '预览结束', cancelled: '已结束对话', error: '无法继续预览',
};
const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function DialogueFlowPreview({ document, startNodeId, entryNodeId, onClose, onLocate, write }: {
  document: DialogueEditorDocument; startNodeId: string; entryNodeId?: string; onClose(): void;
  write: WriteArt;
  onLocate(issue: DialogueMapValidationIssue): void;
}) {
  const [library, setLibrary] = useState<DialoguePreviewPresetLibrary>();
  const [layout,setLayout]=useState<'fit'|'viewport'>(()=>{try{return localStorage.getItem('dialogue-preview-layout')==='viewport'?'viewport':'fit';}catch{return 'fit';}});
  const latestLibrary=useRef<DialoguePreviewPresetLibrary|undefined>(undefined);
  const [refreshing,setRefreshing]=useState(false);
  const [stepConditions, setStepConditions] = useState(false);
  const stepConditionsRef = useRef(false);
  const [preset, setPreset] = useState(defaultPreset);
  const [playingFrom, setPlayingFrom] = useState(startNodeId);
  const [state, setState] = useState<DialogueManagerState>();
  const [prompt, setPrompt] = useState<PreviewPrompt>();
  const [error, setError] = useState('');
  const [issues, setIssues] = useState<DialogueMapValidationIssue[]>([]);
  const [seed,setSeed] = useState(1);
  const [worldSeed, setWorldSeed] = useState(1);
  const [locked,setLocked] = useState(true);
  const [logs, setLogs] = useState<string[]>([]);
  const [inputs, setInputs] = useState<Record<string, string>>(() => Object.fromEntries(
    Object.entries(document.textVariables ?? {}).flatMap(([name,binding]) =>
      binding.source === 'input' && binding.kind === 'shared-variable' ? [[name,binding.valueType === 'integer' ? '0' : binding.valueType === 'boolean' ? 'false' : '']] : [])));
  const [memory, setMemory] = useState<Record<string, string>>(() => {
    const hasCounter = [...document.graph.nodes.values()].some(node =>
      node.kind === 'action' && node.action?.type === 'shared-variable' && node.action.variableOperation === 'add');
    return hasCounter ? Object.fromEntries(previewMemoryFields(document)
      .filter(([,field]) => !field.path.length && field.key.startsWith('dungeon.variable.'))
      .map(([id]) => [id,'0'])) : {};
  });
  const [anchor, setAnchor] = useState({ x: .5, y: .65, visible: true });
  const memoryRef = useRef(memory);
  const anchorRef = useRef(anchor);
  const [scene,setScene]=useState<Scene>();
  const controller=useRef<ReturnType<typeof previewArtwork>|undefined>(undefined);
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<ReturnType<typeof createDialogueFlowPreviewSession> | undefined>(undefined);
  const [screens]=useState(createPreviewScreens);
  const pendingPath=useRef<Address[]>([]);
  const player=usePreviewPlayback(screens,viewportRef,runtimeRef,state,setError);
  const memoryFields = useMemo(() => previewMemoryFields(document), [document]);
  const uiOptions = useMemo(() => getDialogueUiOptions(library ?? {}, dialogueEntryHasChoices(document, playingFrom)),
    [document, library, playingFrom]);

  useEffect(() => {
    const previous = window.document.activeElement as HTMLElement | null;
    viewportRef.current?.focus();
    return () => previous?.focus();
  }, []);

  useEffect(() => {
    const root = viewportRef.current!, canvas = canvasRef.current!;
    const viewport = new LabViewportManager(root, canvas, { setInputEnabled() {} }, () => {});
    const pendingLibrary = loadDialoguePreviewPresetLibrary();
    const ui = createLabUiRuntime({ viewport, previewRoot:root, ui: { setStatus: setError } }, async () => latestLibrary.current ?? pendingLibrary);
    let active = true;
    const runtime = createDialogueFlowPreviewSession({ document, ui: screens.ui(ui.service),
      onNext:player.next,
      stepConditions: () => stepConditionsRef.current,
      onTimeline:t=>{if(active)player.onTimeline(t);},
      onRestoreLogs:log=>{if(active)setLogs(log);},
      captureView(){
        const path=controller.current?.history()??[];
        const mock=memoryRef.current, actor=anchorRef.current;
        return ()=>{
          pendingPath.current=path;
          memoryRef.current=mock;anchorRef.current=actor;
          if(active){setMemory(mock);setAnchor(actor);}
        };
      },
      openVisuals: () => {
        const layer=previewArtwork(document,screens.visuals(createDialogueVisualLayer(viewport)),frame=>{if(active)setScene(frame);},pendingPath.current);
        pendingPath.current=[];
        controller.current=layer;
        return {...layer, dispose(){ if(controller.current===layer)controller.current=undefined; if(active)setScene(undefined); layer.dispose(); }};
      },
      readAnchor: () => anchorRef.current.visible ? anchorRef.current : undefined,
      readMockMemory: () => memoryRef.current,
      onState: next => { if (active) setState(next); },
      onPrompt: next => { if (active) setPrompt(next); },
      onLog: message => { if (active) setLogs(previous => [...previous.slice(-99), message]); },
      onIssues: next => { if (active) setIssues(next); },
      onAction: () => {
        if(root.closest('[inert]'))root.closest('.dialogue-flow-modal')?.querySelector<HTMLElement>('.dp-comparison')?.focus({preventScroll:true});
        else root.focus({preventScroll:true});
      },
    });
    runtimeRef.current = runtime;
    void pendingLibrary.then(async presets => {
      if (!active) return;
      latestLibrary.current=presets;setLibrary(presets);
      await runtime.start(startNodeId, defaultPreset, inputs);
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => {
      active = false;
      runtimeRef.current = undefined;
      // The UI Runtime owns its own React root.
      queueMicrotask(() => { runtime.dispose(); ui.dispose(); viewport.dispose(); });
    };
  }, [document, startNodeId]);

  const play = (nodeId: string, uiPreset = preset, reroll = false, line=0) => {
    if(player.seeking)return;
    player.stop();
    pendingPath.current=(document.graph.nodes.get(nodeId)?.lineOrder??[]).slice(0,line).map(lineId=>({nodeId,lineId}));
    const nextSeed = reroll || !locked ? crypto.getRandomValues(new Uint32Array(1))[0] : seed;
    setSeed(nextSeed);
    setPlayingFrom(nodeId);
    setError('');
    setIssues([]);
    setLogs([]);
    void runtimeRef.current?.start(nodeId, uiPreset, inputs, nextSeed, worldSeed,line).catch(reason => {
      setError(reason instanceof Error ? reason.message : String(reason));
    });
    viewportRef.current?.focus({ preventScroll: true });
  };
  const reloadUi=async()=>{
    if(refreshing)return;
    const old=latestLibrary.current;
    setRefreshing(true);setError('');
    try {
      const fresh=await loadDialoguePreviewPresetLibrary();
      invalidateScripts();
      latestLibrary.current=fresh;
      await screens.refresh();
      setLibrary(fresh);
    } catch(reason) {
      latestLibrary.current=old;
      setError(reason instanceof Error?reason.message:String(reason));
    } finally {setRefreshing(false);}
  };
  const answer = (result: 'next' | 'timeout') => {
    setError('');
    try { prompt?.answer(result); viewportRef.current?.focus(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
  };
  const moveAnchor = (x: number, y: number, visible = anchorRef.current.visible) => {
    anchorRef.current = { x: clamp(x), y: clamp(y), visible };
    setAnchor(anchorRef.current);
  };
  const playback = state?.playback;
  const current = document.graph.nodes.get(playback?.nodeId || playingFrom);
  const isBubble = playback?.presentation?.kind === 'actor-bubble';
  const inputBindings = Object.entries(document.textVariables ?? {}).filter(([, binding]) => binding.source === 'input');
  const pending = !library || state?.status === 'loading';
  const choices = state?.status === 'playing' && current?.kind === 'choice' ? playback?.choices ?? [] : [];
  const choose = (id: string) => {
    if (player.seeking || !runtimeRef.current?.choose(id)) return false;
    viewportRef.current?.focus({preventScroll:true});
    return true;
  };
  const status = state ? statusLabel[state.status] : error ? statusLabel.error : '正在加载';

  return <PreviewWorkspace projection={{screens,layout,library}} onEditing={player.stop} doc={document} controller={controller} scene={scene} write={write}
      onClose={onClose} onNext={player.next}
      onKey={event => {
        event.stopPropagation();
        if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
        if (event.key === 'Tab') {
          const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button, summary, select, input, textarea, [tabindex="0"]')]
            .filter(item => !item.hasAttribute('disabled') && !item.closest('[inert], [hidden], details:not([open]) :not(summary)'));
          const first = stops[0], last = stops.at(-1);
          if (event.shiftKey && window.document.activeElement === first) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && window.document.activeElement === last) { event.preventDefault(); first?.focus(); }
          return;
        }
        if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing
          || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
        if (/^[1-9]$/.test(event.key)) {
          const choice = choices[Number(event.key) - 1];
          if (choice && choose(choice.id)) event.preventDefault();
        } else if ((event.key === 'Enter' || event.key === ' ') && !(event.target as HTMLElement).closest('button, summary')) {
          event.preventDefault();
          player.next();
        }
      }}
      viewport={
        <div className="dialogue-flow-viewport" data-logical-viewport={layout} ref={viewportRef} tabIndex={0} aria-label="游戏对话视口">
          <canvas ref={canvasRef} hidden />
          {isBubble && anchor.visible && <button className="dialogue-flow-anchor" type="button" aria-label="拖动模拟角色锚点"
            style={{ left: `${anchor.x * 100}%`, top: `${anchor.y * 100}%` }}
            onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
            onPointerMove={event => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const rect = viewportRef.current!.getBoundingClientRect();
              if (rect.width && rect.height) moveAnchor((event.clientX - rect.x) / rect.width, (event.clientY - rect.y) / rect.height);
            }}
            onKeyDown={event => {
              const dx = event.key === 'ArrowLeft' ? -.02 : event.key === 'ArrowRight' ? .02 : 0;
              const dy = event.key === 'ArrowUp' ? -.02 : event.key === 'ArrowDown' ? .02 : 0;
              if (dx || dy) { event.preventDefault(); moveAnchor(anchor.x + dx, anchor.y + dy); }
            }} />}
        </div>
      }
      controls={<>
          <div className="dialogue-flow-location" aria-live="polite" data-dialogue-flow-status={state?.status ?? 'loading'}>
            <strong>{current?.title ?? playingFrom}</strong>
            <span>{status}{playback?.status === 'playing' && current?.lineOrder.length ? ` · 第 ${playback.lineIndex + 1}/${current.lineOrder.length} 句` : ''}</span>
          </div>
          {choices.length > 0 && <div className="dialogue-flow-prompt dp-branches" role="group" aria-label="分支调试">
            <strong>分支调试</strong>
            {choices.map((choice, i) => <button type="button" key={choice.id} disabled={player.seeking}
              aria-keyshortcuts={i < 9 ? String(i + 1) : undefined} onClick={() => choose(choice.id)}>
              <span>{i + 1}</span>{choice.text}
            </button>)}
            <label className="dialogue-flow-check"><input type="checkbox" checked={stepConditions}
              onChange={e => { stepConditionsRef.current = e.target.checked; setStepConditions(e.target.checked); }}/>
              选择后逐步确认条件</label>
          </div>}
          <details><summary>跳到指定对白</summary>
            <select aria-label="从指定对白试播" value="" disabled={pending||player.seeking}
              onChange={e=>{
                const [node,line]=JSON.parse(e.target.value);
                play(node,preset,false,line);
              }}>
              <option value="" disabled>选择节点与对白…</option>
              {[...document.graph.nodes.values()].filter(node=>node.lineOrder.length>0).map(node=>
                <optgroup key={node.id} label={node.title||node.id}>
                  {node.lineOrder.map((lineId,i)=><option key={lineId} value={JSON.stringify([node.id,i])}>
                    {i+1}. {node.lines.get(lineId)?.text.slice(0,38)}
                  </option>)}
                </optgroup>)}
            </select>
            <small>直接试播会重置模拟数据，跳过前置节点。返回已播放的对白请用底部历史。</small>
          </details>
          <details><summary>随机与计算</summary>
            <label className="field"><span>抽取种子</span><input type="number" min="0" max="4294967295" value={seed} onChange={e=>setSeed(Number(e.target.value))}/></label>
            <label className="field"><span>噪声种子</span><input type="number" min="0" max="4294967295" value={worldSeed} onChange={e => setWorldSeed(Number(e.target.value))}/></label>
            <label><input type="checkbox" checked={locked} onChange={e=>setLocked(e.target.checked)}/>锁定抽取种子</label>
            <button disabled={pending} onClick={()=>play(playingFrom,preset,true)}>重新随机</button>
            <details><summary>局部变量 · 种子 {state?.calculation?.seed}</summary>
              <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(state?.calculation?.locals,null,2)}</pre>
            </details>
          </details>
          <details open><summary>UI 与布局</summary>
          <button onClick={()=>void reloadUi()} disabled={pending||refreshing||player.seeking}>{refreshing?'读取中…':'刷新 UI 配置 · 保留进度'}</button>
          <label className="field"><span>布局方式</span>
            <select value={layout} onChange={e=>{
              setLayout(e.target.value==='viewport'?'viewport':'fit');
              try{localStorage.setItem('dialogue-preview-layout',e.target.value);}catch{/* session only */}
            }}>
              <option value="fit">等比适应</option><option value="viewport">随视口布局</option>
            </select>
          </label>
          <label className="field"><span>默认 UI 预设</span>
            <select value={preset} disabled={pending} onChange={event => {
              setPreset(event.target.value);
              play(playingFrom, event.target.value);
            }}>
              {!library && <option value={defaultPreset}>底部对话</option>}
              {uiOptions.map(item => <option key={item.key} value={item.key} disabled={!!item.issues.length}>
                {item.name}{item.issues.length ? `（${item.issues.join('；')}）` : ''}
              </option>)}
            </select>
          </label>
          </details>
          {issues.length ? <ul role="alert" className="dialogue-flow-issues">
            {issues.map((issue, index) => {
              const title = issue.nodeId && document.graph.nodes.get(issue.nodeId)?.title;
              const message = [title || issue.nodeId, issue.message].filter(Boolean).join(' · ');
              return <li key={index}>{issue.nodeId || issue.edgeId ? <button type="button" onClick={() => onLocate(issue)}>{message}</button> : message}</li>;
            })}
          </ul> : error || state?.error ? <p role="alert" className="dialogue-flow-error">{error || state?.error}</p> : null}
          {isBubble && <label className="dialogue-flow-check"><input type="checkbox" checked={anchor.visible}
            onChange={event => moveAnchor(anchor.x, anchor.y, event.target.checked)} />模拟角色在画面中</label>}
          {prompt?.instruction.kind === 'event' && <div className="dialogue-flow-prompt">
            <span>等待 {prompt.instruction.events[0].eventType}</span>
            <div className="dialogue-flow-buttons">
              <button type="button" onClick={() => answer('next')}>模拟收到事件</button>
              {prompt.instruction.wait.timeoutMs !== undefined && <button type="button" onClick={() => answer('timeout')}>模拟超时</button>}
            </div>
          </div>}
          {inputBindings.length > 0 && <details><summary>模拟入参</summary>
            {inputBindings.map(([name, binding]) => {
              if (binding.source !== 'input') return null;
              const onChange = (value: string) => setInputs(previous => ({ ...previous, [name]: value }));
              return <label className="field" key={name}><span>{name} · {binding.format?.toUpperCase() ?? binding.valueType}</span>
                {binding.format ? <textarea value={inputs[name] ?? ''} onChange={event => onChange(event.target.value)} maxLength={MAX_DIALOGUE_DATA_INPUT_LENGTH} rows={3} />
                  : <input value={inputs[name] ?? ''} onChange={event => onChange(event.target.value)} placeholder={binding.random ?? String(binding.defaultValue ?? '')} />}
              </label>;
            })}
          </details>}
          {memoryFields.length > 0 && <details><summary>模拟共享内存</summary>
            {memoryFields.map(([id, field]) => <label className="field" key={id} title={[field.key, ...field.path].join(' · ')}>
              <span>{field.name}</span><input value={memory[id] ?? ''} onChange={event => {
                memoryRef.current = { ...memoryRef.current, [id]: event.target.value };
                runtimeRef.current?.clearMemoryOverride(id);
                setMemory(memoryRef.current);
              }} />
            </label>)}
          </details>}
          {logs.length > 0 && <details><summary>随机、事件与动作记录（{logs.length}）</summary>
            <ol>{logs.map((message, index) => <li key={index}>{message}</li>)}</ol>
          </details>}
      </>}
      footer={<>
        {prompt?.instruction.kind === 'condition' && <div className="dp-condition">
          <code>{current?.kind === 'condition' && current.formula || current?.title || '等待条件判断'}</code>
          <button type="button" onClick={() => answer('next')}>计算判断并继续</button>
        </div>}
        {player.controls}
        <button disabled={pending||player.seeking||!current} onClick={()=>play(current!.id)}>重播当前节点</button>
          <div className="dialogue-flow-buttons">
            <button type="button" disabled={pending} onClick={() => play(startNodeId)}>从选中节点播放</button>
            {entryNodeId && entryNodeId !== startNodeId && <button type="button" disabled={pending} onClick={() => play(entryNodeId)}>从检查入口播放</button>}
          </div>
      </>}
    />;
}
