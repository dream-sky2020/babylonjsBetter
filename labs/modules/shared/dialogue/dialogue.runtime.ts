import { resolveParameters } from '@/core/dialogue-map/dialogueParameters';
import { calculationContext } from '@/core/dialogue-map/dialogueCalculation';
import { createCalculationState } from '@/core/dialogue-map/dialogueRandom';
import { DIALOGUE_PORTRAIT_BINDING } from '../../../../core/dialogue-map/dialoguePortrait';
import { bookmarkDialogueData, bindDialogueInputs, readDialogueBinding } from '@/core/dialogue-map/dialogueInputs';
import { DialogueSession, type DialogueFlowInstruction } from '@/core/dialogue-runtime/DialogueSession';
import type { CompiledDialogue } from '@/core/dialogue-map/dialogueCompiler';
import type { UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';
import { resolveDialoguePresentationLayout } from '@/core/dialogue-preview/dialoguePresentationLayout';
import type { LabUiFollowAnchor, LabUiOverlay } from '../ui-runtime/uiRuntime.service';
import type { DialogueConfig } from './dialogue.config';
import type { DialogueManager, DialogueManagerState, DialogueMapContext, DialogueStartOptions } from './dialogue.service';
import type { DialogueVisualLayer } from './dialogueVisualLayer';

export type DialogueRuntimeOptions = {
  config: DialogueConfig;
  load(presetKey: string, entryNodeId: string): Promise<CompiledDialogue>;
  open(presetKey: string, context: Record<string, unknown>, onAction: (action: string) => void, needsChoices: boolean,
    followAnchor: LabUiFollowAnchor | undefined, displayMode: UiDisplayMode): Promise<LabUiOverlay>;
  acquireInput(): () => void;
  openVisuals?(): DialogueVisualLayer;
  preview?: {
    initialLine(): number;
    record(node:string, line:number, restore:(beforeRender:()=>void)=>Promise<void>):void;
  };
  onUiAction?(action: 'next' | 'cancel'): void;
  onUiChoice?(choiceId: string): void;
  readMemory?: DialogueMapContext['readMemory'];
  validateEffect?(instruction: DialogueFlowInstruction, request: DialogueStartOptions): void;
  runEffect?(instruction: DialogueFlowInstruction, request: DialogueStartOptions, signal: AbortSignal): Promise<string | undefined>;
};

/** The service can be installed without mounting the test panel. */
export function createDialogueManager(options: DialogueRuntimeOptions): DialogueManager & { dispose(): void } {
  const session = new DialogueSession(), listeners = new Set<() => void>();
  let status: DialogueManagerState['status'] = 'idle', error = '', pending = false, disposed = false, generation = 0;
  let overlay: LabUiOverlay | null = null, releaseInput: (() => void) | null = null;
  let visuals: DialogueVisualLayer | undefined;
  let opening = false, hidden = false, overlayPreset = '', overlayFallback: string | undefined;
  type Run = { token: number; request: DialogueStartOptions; uiPreset: string; displayMode: UiDisplayMode; controller: AbortController };
  let run: Run | undefined;
  const inspect = (): DialogueManagerState => {
    const effect = session.effect;
    const wait = effect?.kind === 'event' && effect.mode === 'wait' ? effect.wait : undefined;
    return { status, ...(run?.request.calculation ? { calculation:structuredClone(run.request.calculation) } : {}), busy: pending || opening || status === 'playing', error, waiting: !!wait, allowsMovement: wait?.allowMovement === true,
      playback: status === 'idle' || status === 'loading' ? null : session.inspect() };
  };
  const notify = () => listeners.forEach(listener => listener());
  const context = (): Record<string, unknown> => {
    const state = session.inspect();
    // Saved UI documents may still bind the original key.
    return { 'dialogue.label': state.label, 'dialogue.speaker': state.label, 'dialogue.text': state.text,
      [DIALOGUE_PORTRAIT_BINDING]: JSON.stringify(state.portrait ?? null),
      'dialogue.choices': JSON.stringify(state.choices), 'dialogue.canAdvance': Number(state.canAdvance) };
  };
  const cleanup = () => {
    const current = overlay; overlay = null; hidden = false; overlayPreset = ''; overlayFallback = undefined;
    const visualLayer = visuals; visuals = undefined;
    try { current?.dispose(); } finally {
      try { visualLayer?.dispose(); } finally { const release = releaseInput; releaseInput = null; release?.(); }
    }
  };
  const active = (current: Run) => !disposed && current.token === generation;
  const fail = (current: Run, failure: unknown) => {
    if (!active(current)) return;
    current.controller.abort(); session.cancel(); status = 'error';
    error = failure instanceof Error ? failure.message : String(failure);
    cleanup(); notify();
  };
  const sync = async (current: Run, restoring=false):Promise<void> => {
    let steps = 0;
    while (active(current) && session.effect) {
      if (++steps > 100) throw new Error('对话连续执行超过 100 个非对白节点。');
      const instruction = session.effect;
      if (instruction.kind === 'calculate') {
        const req = current.request;
        calculationContext(req.calculation!,instruction.id,req.inputs,req.map?.readMemory ?? options.readMemory,req.onCalculation).execute(instruction.assignments);
        session.advanceEffect(instruction.next);
        continue;
      }
      if (instruction.kind === 'event' && instruction.mode === 'wait') {
        if (instruction.wait.allowMovement) {
          if (overlay && !hidden) { overlay.hide(); hidden = true; }
          visuals?.hide();
          const release = releaseInput; releaseInput = null; release?.();
        } else {
          releaseInput ??= options.acquireInput();
          if (hidden) { overlay?.show(); hidden = false; }
          overlay?.update(context());
        }
      }
      const req = current.request;
      const resolved = instruction.parameters?.length ? resolveParameters(instruction,
        calculationContext(req.calculation!, instruction.id, req.inputs, req.map?.readMemory ?? options.readMemory, req.onCalculation)) : instruction;
      const next = options.runEffect!(resolved, req, current.controller.signal);
      notify();
      const target = await next;
      if (!active(current)) return;
      session.advanceEffect(target);
    }
    if (!active(current)) return;
    const playback = session.inspect();
    if (playback.status === 'ended') { status = 'ended'; cleanup(); notify(); return; }
    releaseInput ??= options.acquireInput();
    if (playback.visuals) {
      visuals ??= options.openVisuals?.();
      visuals?.update(playback.visuals, {nodeId:playback.nodeId,lineIndex:playback.lineIndex});
      visuals?.show();
    }
    const { presetKey: preset, fallbackPresetKey } = resolveDialoguePresentationLayout(current.uiPreset, playback);
    const needsChoices = playback.presentation ? playback.choices.length > 0 : session.hasChoices;
    const followAnchor: LabUiFollowAnchor | undefined = fallbackPresetKey ? {
      fallbackPresetKey,
      read() {
        if (!active(current)) return undefined;
        const presentation = session.inspect().presentation;
        return presentation?.kind === 'actor-bubble' ? current.request.map?.readActorAnchor?.(presentation.anchor) : undefined;
      },
    } : undefined;
    if (overlay && (preset !== overlayPreset || fallbackPresetKey !== overlayFallback)) {
      overlay.dispose();
      overlay = null;
      hidden = false;
    }
    if (!overlay) {
      opening = true;
      try {
        const result = await options.open(preset, context(), action => {
          if (!active(current) || status !== 'playing') return;
          if (action === 'dialogue.next' || action === 'dialogue.cancel') {
            const command = action === 'dialogue.next' ? 'next' : 'cancel';
            if (options.onUiAction) options.onUiAction(command);
            else manager[command]();
          } else if (action.startsWith('dialogue.choose:')) {
            const choiceId = decodeURIComponent(action.slice('dialogue.choose:'.length));
            if (options.onUiChoice) options.onUiChoice(choiceId);
            else manager.choose(choiceId);
          }
        }, needsChoices, followAnchor, current.displayMode);
        if (!active(current)) { result.dispose(); return; }
        overlay = result;
        overlayPreset = preset;
        overlayFallback = fallbackPresetKey;
      } finally { opening = false; if (!active(current) && !disposed) notify(); }
    }
    if (hidden) { overlay.show(); hidden = false; }
    overlay.update(context());
    if (options.preview && !restoring) {
      const restoreSession=session.bookmark();
      const restoreData=bookmarkDialogueData(current.request.inputs);
      const calculation=structuredClone(current.request.calculation!);
      options.preview.record(playback.nodeId,playback.lineIndex,async beforeRender=>{
        if (disposed || opening || pending) throw Error('预览正在切换，请稍后重试。');
        const token=++generation;
        run?.controller.abort();
        cleanup();
        restoreSession();
        restoreData();
        Object.assign(current.request.calculation!,structuredClone(calculation));
        const restored=run={...current,token,controller:new AbortController()};
        status='playing'; error='';
        try { beforeRender(); await sync(restored,true); }
        catch (reason) { fail(restored,reason); throw reason; }
      });
    }
    notify();
  };
  const resume = (current: Run) => { void sync(current).catch(failure => fail(current, failure)); };
  const manager: DialogueManager & { dispose(): void } = {
    inspect,
    checkpoint() {
      if (status !== 'playing' || session.effect || !run?.request.calculation || opening) return;
      const { presetKey,nodeId,lineIndex } = session.inspect();
      return {presetKey,nodeId,lineIndex,calculation:structuredClone(run.request.calculation)};
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async start(request: DialogueStartOptions = {}) {
      if (disposed) throw new Error('对话管理模块已释放。');
      if (inspect().busy) throw new Error('已有对话正在启动或播放，请先结束当前对话。');
      const token = ++generation;
      // Capture this request; editing configuration affects only the next conversation.
      const saved = request.resume;
      const preset = request.presetKey ?? saved?.presetKey ?? options.config.preset, entry = saved?.nodeId ?? request.entryNodeId ?? options.config.entry;
      if (saved && saved.presetKey !== preset) throw Error('存档与对话预设不一致。');
      const uiPreset = request.uiPresetKey ?? options.config['ui-preset'];
      const current: Run = { token, request: { ...request, presetKey: preset, inputs: request.inputs && Object.fromEntries(Object.entries(request.inputs).map(([name, value]) =>
        [name, typeof value === 'object' && value !== null ? { ...value } : value])) }, uiPreset,
        displayMode: options.config['display-mode'], controller: new AbortController() };
      run = current;
      pending = true; status = 'loading'; error = ''; notify();
      try {
        const program = await options.load(preset, entry);
        if (disposed || token !== generation) return;
        if (saved && (program.instructions[entry]?.kind !== 'choice' || !Number.isSafeInteger(saved.lineIndex) || saved.lineIndex < 0
          || !Number.isSafeInteger(saved.calculation.cursor) || saved.calculation.cursor < 0)) throw Error('对话存档无效。');
        const calc = current.request.calculation = saved ? structuredClone(saved.calculation) : createCalculationState(request.seed,request.worldSeed);
        current.request.inputs = bindDialogueInputs(program.textVariables, current.request.inputs, calc.seed);
        if (current.request.onCalculation) {
          for (const [name,binding] of Object.entries(program.textVariables ?? {})) {
            if (binding.source === 'input' && binding.random && !Object.hasOwn(request.inputs ?? {},name)) {
              current.request.onCalculation({ node: '入参', name, result: JSON.stringify(current.request.inputs[name]).slice(0,160) });
            }
          }
        }
        const readMemory = current.request.map?.readMemory ?? options.readMemory;
        const locals = calculationContext(calc,'',current.request.inputs,readMemory);
        const playback = session.start(program, instruction => {
          if (instruction.kind === 'calculate') return;
          if (!options.runEffect) throw Error('该对话需要条件判断或剧情事件接入。');
          options.validateEffect?.(instruction,current.request);
        },
          (binding, name) => binding.source === 'input' && binding.local
            ? locals.read(binding,name) as import('@/core/dialogue-map/dialogueMap.types').DialogueScalar
            : readDialogueBinding(binding, name, current.request.inputs, readMemory),
          (name, binding, error) => {
            const reference = binding?.source === 'input' ? '对话入参' : binding ? [binding.key, ...binding.path].join('.') : '未绑定';
            console.warn(`对话预设「${preset}」的文本变量「${name}」不可读（${reference}）。`, ...(error === undefined ? [] : [error]));
          });
        if (saved) {
          const node = program.instructions[entry];
          if (node.kind !== 'choice' || saved.lineIndex >= Math.max(1,node.lines.length)) throw Error('存档对白已不存在。');
          for (let i=0;i<saved.lineIndex;i++) session.next();
        }
        if (!saved && options.preview) {
          const index=options.preview.initialLine();
          const node=program.instructions[entry];
          if (index && (node.kind!=='choice' || !Number.isInteger(index) || index<0 || index>=node.lines.length)) throw Error('目标对白不存在。');
          for(let i=0;i<index;i++)session.next();
        }
        if (playback.status === 'ended') { status = 'ended'; return; }
        status = 'playing';
        if (session.effect) resume(current);
        else await sync(current);
      } catch (failure) {
        if (active(current)) {
          fail(current, failure);
          throw failure;
        }
      } finally { pending = false; if (!disposed) notify(); }
    },
    next() {
      if (status !== 'playing' || !run || opening || !session.next()) return false;
      resume(run);
      return true;
    },
    choose(id) {
      if (status !== 'playing' || !run || opening || session.effect || !session.inspect().choices.some(choice => choice.id === id)) return false;
      session.choose(id);
      resume(run);
      return true;
    },
    cancel() {
      if (disposed || !inspect().busy) return false;
      generation++; run?.controller.abort(); run = undefined; session.cancel(); status = 'cancelled'; cleanup(); notify();
      return true;
    },
    dispose() { if (disposed) return; disposed = true; generation++; run?.controller.abort(); run = undefined; session.cancel(); cleanup(); listeners.clear(); },
  };
  return manager;
}
