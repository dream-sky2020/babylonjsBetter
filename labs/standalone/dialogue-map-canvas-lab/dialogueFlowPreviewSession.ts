import { compileDialogueEditorDocument } from '@/core/dialogue-map/dialogueCompiler';
import type { DialogueInputs } from '@/core/dialogue-map/dialogueInputs';
import { reachableDialogueNodes } from '@/core/dialogue-map/dialogueMap';
import type { DialogueEditorDocument, DialogueMapValidationIssue, DialogueScalar, DialogueValue } from '@/core/dialogue-map/dialogueMap.types';
import { getDialogueUiIssues } from '@/core/dialogue-preview/dialogueUiCompatibility';
import type { DialogueFlowInstruction } from '@/core/dialogue-runtime/DialogueSession';
import { isScalar } from '@/core/inputs/definitions.js';
import { dialogueRuleCatalog } from './dialogueRuleCatalog';
import { addTomlInteger } from '@/core/dungeon-interaction/dungeonDialogueComponentInput';
import { refreshDialogueTomlInput } from '@/core/dialogue-map/dialogueInputs';
import { resolveDialogueCondition, resolveValue } from '@/labs/modules/shared/dialogue/dialogue.effects';
import { createDialogueManager, type DialogueRuntimeOptions } from '@/labs/modules/shared/dialogue/dialogue.runtime';
import type { DialogueManagerState } from '@/labs/modules/shared/dialogue/dialogue.service';
import type { LabUiRuntimeService } from '@/labs/modules/shared/ui-runtime/uiRuntime.service';

export const memoryFieldId = (key: string, path: readonly string[]) => JSON.stringify([key, path]);

export function previewMemoryFields(document: DialogueEditorDocument) {
  const references = new Map<string, { name: string; key: string; path: string[] }>();
  const add = (key: string, path: string[], name = [key, ...path].join(' · ')) => {
    const id = memoryFieldId(key, path);
    if (!references.has(id)) references.set(id, { name, key, path });
  };
  const addValue = (value: DialogueValue) => { if (value.type === 'memory') add(value.key, value.path); };
  for (const [name, binding] of Object.entries(document.textVariables ?? {})) {
    if (binding.source !== 'input') add(binding.key, binding.path, name);
  }
  for (const node of document.graph.nodes.values()) {
    if (node.kind === 'condition' && node.condition) {
      const comparisons = node.condition.type === 'compare' ? [node.condition] : node.condition.conditions;
      comparisons.forEach(({ left, right }) => { addValue(left); addValue(right); });
    }
    if (node.kind === 'event') {
      node.events.forEach(event => Object.values(event.payload ?? {}).forEach(addValue));
      if (node.mode === 'wait') node.wait.filters.forEach(filter => addValue(filter.value));
    }
  }
  return [...references.entries()];
}

export function compilePreviewEntry(document: DialogueEditorDocument, entryNodeId: string) {
  const reached = reachableDialogueNodes(document, entryNodeId);
  return compileDialogueEditorDocument({ ...document, graph: {
    nodes: new Map([...document.graph.nodes].filter(([id]) => reached.has(id))),
    edges: new Map([...document.graph.edges].filter(([, edge]) => reached.has(edge.from.nodeId))),
  } }, entryNodeId, dialogueRuleCatalog);
}

function scalar(raw: string | undefined): DialogueScalar | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || typeof value === 'number' && Number.isFinite(value)) return value;
  } catch { /* Unquoted text is a string. */ }
  return raw;
}

type InteractiveEffect = Extract<DialogueFlowInstruction, { kind: 'condition' } | { kind: 'event'; mode: 'wait' }>;
export type PreviewPrompt = { instruction: InteractiveEffect; answer(result: 'next' | 'timeout'): void };

export type Timeline = { labels:string[]; index:number; seeking:boolean };
export function createDialogueFlowPreviewSession(options: {
  document: DialogueEditorDocument;
  ui: LabUiRuntimeService;
  openVisuals?: DialogueRuntimeOptions['openVisuals'];
  readAnchor: () => { x: number; y: number } | undefined;
  readMockMemory: () => Record<string, string>;
  onState: (state: DialogueManagerState) => void;
  onPrompt: (prompt: PreviewPrompt | undefined) => void;
  onLog: (message: string) => void;
  onIssues?: (issues: DialogueMapValidationIssue[]) => void;
  onAction: () => void;
  onNext?: () => void;
  stepConditions?: () => boolean;
  onTimeline?: (timeline:Timeline)=>void;
  captureView?: ()=>()=>void;
  onRestoreLogs?: (log:string[])=>void;
}) {
  const { document, ui, onPrompt } = options;
  let logs:string[]=[];
  const onLog=(message:string)=>{logs=[...logs.slice(-99),message];options.onLog(message);};
  const history:{label:string;resume:()=>Promise<void>}[]=[];
  let index=-1, seeking=false, startLine=0;
  const publish=()=>options.onTimeline?.({labels:history.map(h=>h.label),index,seeking});
  const toml=new Map<string,string>();
  const memoryFields = previewMemoryFields(document);
  const localValues = new Map<string, DialogueScalar>();
  const initialValues = new Map<string, DialogueScalar>();
  const readMemory = (key: string, path: readonly string[]) => {
    const id = memoryFieldId(key, path);
    return localValues.has(id) ? localValues.get(id) : scalar(options.readMockMemory()[id]);
  };
  // Only fast-forward conditions between a selected branch and its next line.
  let followBranch = false;
  function choose(id: string): boolean {
    if (seeking || !manager.inspect().playback?.choices.some(choice => choice.id === id)) return false;
    followBranch = !options.stepConditions?.();
    if (manager.choose(id)) return true;
    followBranch = false;
    return false;
  }
  const manager = createDialogueManager({
    onUiChoice: choose,
    openVisuals: options.openVisuals,
    preview:{
      initialLine:()=>startLine,
      record(nodeId,line,restore){
        followBranch = false;
        const node=document.graph.nodes.get(nodeId);
        const text=node?.lines.get(node.lineOrder[line])?.text??'';
        const values=new Map(localValues), data=new Map(toml), log=logs;
        const restoreView=options.captureView?.();
        history.splice(index+1);
        history.push({
          label:(node?.title||nodeId)+' · '+(line+1)+' '+text.slice(0,26),
          resume:()=>restore(()=>{
            localValues.clear(); values.forEach((v,k)=>localValues.set(k,v));
            toml.clear(); data.forEach((v,k)=>toml.set(k,v));
            logs=log;options.onRestoreLogs?.([...log]);restoreView?.();
          }),
        });
        if(history.length>200)history.shift();
        index=history.length-1;publish();
      },
    },
    config: { preset: document.presetKey, entry: '', 'ui-preset': 'default_dialogue_ui', 'display-mode': 'fit' },
    async load(_preset, entry) {
      const { program, issues } = compilePreviewEntry(document, entry);
      options.onIssues?.(issues.filter(issue => issue.severity === 'error'));
      if (program) return program;
      throw new Error(issues.filter(issue => issue.severity === 'error').map(issue => {
        const title = issue.nodeId && document.graph.nodes.get(issue.nodeId)?.title;
        return [title || issue.nodeId, issue.lineId, issue.message].filter(Boolean).join(' · ');
      }).join('\n'));
    },
    open: (presetKey, context, onAction, needsChoices, followAnchor, displayMode) => ui.open({
      id: 'dialogue', presetKey, context, followAnchor, inputMode: 'modal', displayMode,
      onAction(action) {
        options.onAction();
        if(action==='dialogue.next' && options.onNext)options.onNext();
        else onAction(action);
      },
      validatePreset(layout) {
        const issues = getDialogueUiIssues(layout, needsChoices);
        if (issues.length) throw new Error(`对话 UI 预设 ${layout.presetKey} 不兼容：${issues.join('；')}。`);
      },
    }),
    acquireInput: () => () => {},
    runEffect(instruction, request, signal) {
      signal.throwIfAborted();
      if (instruction.kind === 'calculate') return Promise.resolve(instruction.next);
      if (instruction.kind === 'condition' && followBranch) {
        const target = resolveDialogueCondition(instruction, request);
        onLog('条件 ' + (document.graph.nodes.get(instruction.id)?.title || instruction.id) + ' → ' +
          (target ? document.graph.nodes.get(target)?.title || target : '结束'));
        return Promise.resolve(target);
      }
      if (instruction.kind === 'action') {
        const action = instruction.action;
        onLog('动作参数 ' + JSON.stringify(action));
        if (action.type === 'toml-input-add') {
          const text = request.map!.addTomlInput!(action);
          refreshDialogueTomlInput(request.inputs,action.input,text);
          onLog('模拟写回 ' + action.input + '.' + action.path + ' 增量 ' + action.amount);
        } else if (action.type === 'shared-variable-input') {
          request.map?.execute({ ...action, type: 'shared-variable', variableId: action.input });
        } else if (action.type === 'shared-variable') request.map?.execute(action);
        else onLog(`地图动作：${action.type}（仅记录）`);
        return Promise.resolve(instruction.next);
      }
      if (instruction.kind === 'event' && instruction.mode === 'send') {
        instruction.events.forEach(event => {
          const values = Object.fromEntries(Object.entries(event.payload ?? {}).map(([key,value]) => [key,resolveValue(value,request)]));
          onLog('模拟发布：' + event.eventType + ' ' + JSON.stringify(values));
        });
        return Promise.resolve(instruction.next);
      }
      if (instruction.kind === 'event') onLog('等待匹配 ' + instruction.events[0].eventType + ' ' +
        JSON.stringify(instruction.wait.filters.map(f => ({ ...f,value:resolveValue(f.value,request) }))));
      return new Promise((resolve, reject) => {
        const abort = () => { onPrompt(undefined); reject(signal.reason); };
        signal.addEventListener('abort', abort, { once: true });
        let answered = false;
        onPrompt({
          instruction,
          answer(result) {
            if (answered || signal.aborted) return;
            const target = instruction.kind === 'condition' ? resolveDialogueCondition(instruction, request)
              : result === 'timeout' ? instruction.timeout : instruction.next;
            answered = true;
            signal.removeEventListener('abort', abort);
            onPrompt(undefined);
            if (instruction.kind === 'event') onLog(`模拟${result === 'timeout' ? '超时' : '收到事件'}：${instruction.events[0].eventType}`);
            resolve(target);
          },
        });
      });
    },
  });
  const unsubscribe = manager.subscribe(() => {
    const state=manager.inspect();
    if(!seeking && (state.status!=='playing'||document.graph.nodes.get(state.playback?.nodeId??'')?.kind!=='choice')){
      if(index<history.length-1)history.splice(index+1);
      index=history.length;publish();
    }
    options.onState(state);
  });
  async function seek(position:number){
    const item=history[position];
    if(!item || seeking)return;
    followBranch = false;
    seeking=true;publish();
    try {await item.resume();index=position;}
    finally {seeking=false;publish();}
  }
  return {
    manager,seek,choose,
    next(){
      if(seeking)return;
      if(index+1<history.length && manager.inspect().playback?.canAdvance)return seek(index+1);
      manager.next();
    },
    async start(entryNodeId: string, uiPresetKey: string, fields: Record<string, string>, seed = 1, worldSeed = 1, line=0) {
      if(seeking)return;
      followBranch = false;
      manager.cancel();
      history.length=0;index=-1;startLine=line;logs=[];toml.clear();publish();
      initialValues.clear();
      localValues.clear();
      const bindings = document.textVariables ?? {};
      const inputs: Record<string, DialogueInputs[string]> = Object.create(null);
      const sharedInputs = new Set<string>();
      for (const [name, binding] of Object.entries(bindings)) {
        if (binding.source !== 'input' || !Object.hasOwn(fields, name)) continue;
        const raw = fields[name];
        if (binding.random && !raw.trim()) continue;
        const value = binding.valueType === 'string' ? raw : scalar(raw);
        if (binding.format ? !!raw.trim() : isScalar(binding.valueType, value)) {
          if (binding.kind === 'value') inputs[name] = value as string | number | boolean;
          else {
            sharedInputs.add(name);
            initialValues.set(name, value!);
            inputs[name] = { kind: 'shared-variable', variableId: name, valueType: binding.valueType,
              read: () => (localValues.get(name) ?? initialValues.get(name)) as string | number | boolean };
          }
        } else if (raw.trim()) throw new Error(`对话入参「${name}」的类型需要是 ${binding.valueType}。`);
      }
      const memory = options.readMockMemory();
      for (const [id] of memoryFields) {
        const value = scalar(memory[id]);
        if (value !== undefined) initialValues.set(id, value);
      }
      await manager.start({ entryNodeId, uiPresetKey, inputs, seed, worldSeed,
        onCalculation: ({node,name,result}) => onLog(node+' · '+name+' → '+result), map: {
        loadId: 0, readMemory, readActorAnchor: options.readAnchor,
        addTomlInput({input,path,amount}) {
          const binding = bindings[input];
          const source = toml.get(input) ?? inputs[input] ?? (binding?.source === 'input' ? binding.defaultValue : undefined);
          if (typeof source !== 'string') throw Error('缺少模拟 TOML 入参 ' + input);
          const text = addTomlInteger(source,path,amount);
          toml.set(input,text);
          return text;
        },
        execute(action) {
          if (action.type !== 'shared-variable') return;
          const candidates = memoryFields.filter(([, field]) => !field.path.length
            && (field.key === `dungeon.variable.lab.${action.variableId}`
              || field.key.startsWith('dungeon.variable.map.') && field.key.endsWith(`.${action.variableId}`)));
          const id = sharedInputs.has(action.variableId) ? action.variableId : candidates.length === 1 ? candidates[0][0] : undefined;
          if (!id) {
            onLog(`共享变量 ${action.variableId}（仅记录，缺少唯一的模拟字段）`);
            return;
          }
          const current = localValues.has(id) ? localValues.get(id) : sharedInputs.has(id) ? initialValues.get(id) : scalar(options.readMockMemory()[id]);
          const value = action.variableOperation === 'reset' ? initialValues.get(id)
            : action.variableOperation === 'add' && typeof current === 'number' ? Math.max(action.minimum ?? -Infinity, current + Number(action.value))
            : action.variableOperation === 'toggle' && typeof current === 'boolean' ? !current
            : !action.variableOperation || action.variableOperation === 'set' ? action.value : undefined;
          if (value !== undefined) localValues.set(id, value);
          onLog(value === undefined ? `共享变量 ${action.variableId}（请填写模拟初始值）` : `模拟变量 ${action.variableId} = ${value}`);
        },
      } });
    },
    clearMemoryOverride(id: string) {
      localValues.delete(id);
      if(index<history.length-1){history.splice(index+1);publish();}
    },
    dispose() { unsubscribe(); manager.dispose(); },
  };
}
