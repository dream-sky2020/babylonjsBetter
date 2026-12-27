import type { LabModule } from '@/labs/kit/labKit.types';
import { defineLabAction, type LabActionOutcome } from '@/labs/kit/actions/LabActionDispatcher';
import { loadDialogueEditorDocumentLibrary } from '@/core/dialogue-map/dialogueMapPresetRepository';
import type { DialogueEditorDocumentLibrary } from '@/core/dialogue-map/dialogueMap.types';
import { compileDialogueEditorDocument } from '@/core/dialogue-map/dialogueCompiler';
import { dialogueEntryHasChoices } from '@/core/dialogue-map/dialogueMap';
import { loadDialoguePreviewPresetLibrary } from '@/core/dialogue-preview/dialoguePreviewPresetRepository';
import { getDialogueUiIssues, getDialogueUiOptions } from '@/core/dialogue-preview/dialogueUiCompatibility';
import { LAB_UI_RUNTIME } from '../ui-runtime/uiRuntime.service';
import { LAB_DIALOGUE } from './dialogue.service';
import { registerDialogueConfig } from './dialogue.config';
import { createDialogueManager } from './dialogue.runtime';
import { createDialogueVisualLayer } from './dialogueVisualLayer';
import { mountDialoguePanel } from './dialogue.panel';
import { runDialogueEffect, validateDialogueEffect } from './dialogue.effects';
import { dialogueRuleCatalog } from './dialogueRuleCatalog';
import { dialogueQuestAcceptedEvent, dialogueRewardEvent } from './dialogue.protocol';
import { registerLabMemoryView } from '@/labs/kit/shared-memory/registerLabMemoryView';

const advanceAction = defineLabAction('dialogue.advance', '继续对话');
const chooseAction = defineLabAction<string>('dialogue.choose', '选择对话选项');
const cancelAction = defineLabAction('dialogue.cancel', '取消对话');
const feedback = (handled: boolean, reason: string): LabActionOutcome =>
  handled ? { status: 'handled' } : { status: 'ignored', reason };

export const dialogueLabModule: LabModule = {
  id: 'dialogue', dependencies: ['ui-runtime'],
  events: [{ definition: dialogueQuestAcceptedEvent, publishes: true }, { definition: dialogueRewardEvent, publishes: true }],
  setup(context) {
    const config = registerDialogueConfig(context.config), ui = context.services.get(LAB_UI_RUNTIME);
    let library: Promise<DialogueEditorDocumentLibrary> | undefined;
    const loadLibrary = () => library ??= loadDialogueEditorDocumentLibrary();
    const manager = createDialogueManager({ config,
      openVisuals: () => createDialogueVisualLayer(context.viewport),
      readMemory: context.memory.readScalar,
      validateEffect: (instruction, request) => validateDialogueEffect(instruction, request, context.services.invokeAction),
      runEffect: (instruction, request, signal) => runDialogueEffect(context.communication, instruction, request, signal, request.map?.readMemory ?? context.memory.readScalar, context.services.invokeAction),
      async load(presetKey, entryNodeId) {
        const source = (await loadLibrary())[presetKey];
        if (!source) throw new Error(`对话预设不存在：${presetKey}`);
        const result = compileDialogueEditorDocument(source, entryNodeId, dialogueRuleCatalog);
        if (!result.program) throw new Error(result.issues.filter(item => item.severity === 'error').map(item => item.message).join('\n'));
        return result.program;
      },
      open: (presetKey, values, onAction, needsChoices, followAnchor, displayMode) => ui.open({
        id: 'dialogue', presetKey, context: values, onAction, inputMode: 'modal', displayMode, followAnchor,
        validatePreset(document) {
          const issues = getDialogueUiIssues(document, needsChoices);
          if (issues.length) throw new Error(`对话 UI 预设 ${presetKey} 不兼容：${issues.join('；')}。`);
        },
      }),
      onUiAction: command => { context.actions.dispatch(command === 'next' ? advanceAction : cancelAction, 'ui', undefined); },
      onUiChoice: choiceId => { context.actions.dispatch(chooseAction, 'ui', choiceId); },
      acquireInput() {
        keyboard.setEnabled(true);
        const lock = context.keyboard.acquireLock({ ownerId: 'dialogue', label: '对话播放', allowConsumers: ['dialogue-controls'],
          allowActions: [advanceAction.id, chooseAction.id, cancelAction.id] });
        return () => { lock.release(); keyboard.setEnabled(false); };
      },
    });
    const actionRegistrations = [
      context.actions.register(advanceAction, 'dialogue', () => feedback(manager.next(), '当前对话无法继续')),
      context.actions.register(chooseAction, 'dialogue', choiceId => feedback(manager.choose(choiceId), '当前对话没有该选项')),
      context.actions.register(cancelAction, 'dialogue', () => feedback(manager.cancel(), '当前没有进行中的对话')),
    ];
    const keyboard = context.keyboard.register({ id: 'dialogue-controls', label: '对话继续与选择',
      keys: ['Enter', 'Space', 'Escape', ...Array.from({ length: 9 }, (_, i) => `Digit${i + 1}`)],
      actionHints: [
        { actionId: advanceAction.id, label: '继续', keys: () => manager.inspect().playback?.canAdvance ? ['Enter', 'Space'] : [] },
        { actionId: chooseAction.id, label: '选择', keys: () =>
          (manager.inspect().playback?.choices ?? []).slice(0, 9).map((_, index) => `Digit${index + 1}`) },
        { actionId: cancelAction.id, label: '结束对话', keys: () => ['Escape'] },
      ],
      enabled: false, priority: 1000, intercept: true, preventDefault: true,
      onKeyDown(event) {
        if (event.repeat) return 'handled';
        if (event.code === 'Escape') context.actions.dispatch(cancelAction, 'keyboard', undefined);
        else if (event.code === 'Enter' || event.code === 'Space') context.actions.dispatch(advanceAction, 'keyboard', undefined);
        else {
          const choice = manager.inspect().playback?.choices[Number(event.code.slice(5)) - 1];
          if (choice) context.actions.dispatch(chooseAction, 'keyboard', choice.id);
        }
        return 'handled';
      },
    });
    const cancelWait = context.keyboard.register({
      id: 'dialogue-cancel-wait', label: '取消等待中的对话', keys: ['Escape'], enabled: false,
      actionHints: [{ actionId: cancelAction.id, label: '结束对话' }],
      priority: 1000, intercept: true, preventDefault: true,
      onKeyDown(event) { if (!event.repeat) context.actions.dispatch(cancelAction, 'keyboard', undefined); return 'handled'; },
    });
    const memory = registerLabMemoryView(context.memory, 'dialogue.current', '当前对话状态', () => {
      const { playback, ...state } = manager.inspect();
      return {
        ...state, presetKey: playback?.presetKey ?? null, nodeId: playback?.nodeId ?? null,
        // Saved text variable bindings can still read the original memory field.
        lineIndex: playback?.lineIndex ?? null, label: playback?.label ?? null, speaker: playback?.label ?? null,
        choiceIds: playback?.choices.map(choice => choice.id) ?? [],
      };
    });
    const offWaiting = manager.subscribe(() => {
      cancelWait.setEnabled(manager.inspect().waiting);
      memory.markChanged();
    });
    const offCheckpoint = context.labState.registerCheckpointGuard(() => manager.inspect().busy
      ? { message: '对话尚未结束，请结束或取消对话后再存档或读档。' } : undefined);
    context.services.set(LAB_DIALOGUE, manager);
    const panel = mountDialoguePanel(context.ui, manager, config, patch => {
      if (context.config) context.config.update('dialogue', patch);
      else Object.assign(config, patch);
    }, () => { context.actions.dispatch(cancelAction, 'ui', undefined); });
    return {
      async start() {
        const [sources, interfaces] = await Promise.all([loadLibrary(), loadDialoguePreviewPresetLibrary()]);
        panel.setCatalog(Object.entries(sources).map(([key, source]) => ({ key, name: source.name,
          entries: [...source.graph.nodes.values()].map(node => ({ id: node.id, name: node.title })) })), (preset, entry) =>
          getDialogueUiOptions(interfaces, !!sources[preset] && dialogueEntryHasChoices(sources[preset], entry)));
      },
      dispose() {
        panel.dispose(); offWaiting(); offCheckpoint(); memory.dispose(); manager.dispose(); cancelWait.dispose(); keyboard.dispose();
        actionRegistrations.forEach(unregister => unregister());
        context.services.delete(LAB_DIALOGUE); library = undefined;
      },
    };
  },
};
