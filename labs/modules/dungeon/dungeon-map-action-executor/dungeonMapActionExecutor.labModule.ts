import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import { dungeonActorActionOptions } from '@/core/dungeon-interaction/dungeonActorAction';
import { validateDungeonMapAction, type ExecutableInteractionAction } from '@/core/entity/components/event.component';
import { DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import { DUNGEON_PLAYER_STATE_MEMORY } from '../dungeon-runtime/dungeonRuntime.memory';
import { LAB_MESSAGE_BAR } from '@/labs/modules/shared/message-bar/messageBar.service';
import { LAB_DIALOGUE } from '@/labs/modules/shared/dialogue/dialogue.service';
import { DUNGEON_VISUAL_OBJECT_CONTROL } from '../dungeon-visual-object-control/dungeonVisualObjectControl.labModule';
import { createDungeonDialogueActorAnchor } from './dungeonDialogueActorAnchor';
import { createDungeonSharedVariableRuntime } from './dungeonSharedVariableRuntime';
import { addDungeonDialogueTomlValue, readDungeonDialogueComponentInput } from '@/core/dungeon-interaction/dungeonDialogueComponentInput';
import type { DungeonMapDocumentV2 } from '@/core/map-document';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import type { LabModule } from '@/labs/kit';
import { dungeonVariableChangedEvent, type DungeonMapActionContext } from './dungeonMapActionExecutor.protocol';
export { dungeonVariableChangedEvent, type DungeonMapActionContext } from './dungeonMapActionExecutor.protocol';
export const DUNGEON_MAP_ACTION_EXECUTOR = createServiceToken<{
  execute(action: ExecutableInteractionAction, input: DungeonMapActionContext): void | Promise<void>;
}>('dungeon:map-action-executor');

export const dungeonMapActionExecutorLabModule: LabModule = {
  id: 'dungeon-map-action-executor',
  dependencies: ['dungeon-map-loader', 'dungeon-overhead-view', 'message-bar', 'dungeon-visual-object-control'],
  events: [{ definition: dungeonVariableChangedEvent, publishes: true }],
  setup(context) {
    const assembly = context.services.get(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY);
    const player = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
    const variables = createDungeonSharedVariableRuntime(context.memory);
    const readActorAnchor = createDungeonDialogueActorAnchor(context);
    const channel = 'dungeon-interaction';
    let activeMap: { loadId: number; document: DungeonMapDocumentV2; sources: Map<string, { entityName?: string; tileId?: string }> } | undefined;
    const offPreparation = assembly.registerPreparation('dungeon-map-action-executor', runtime => ({
      document: runtime.map.document, variables: variables.prepare(runtime.map.document),
    }), (prepared, loadId) => {
      variables.commit(prepared.variables, loadId);
      const document = prepared.document;
      const sources = new Map<string, { entityName?: string; tileId?: string }>();
      for (const event of [...(document.components.event ?? []), ...(document.components['variable-trigger'] ?? [])]) {
        sources.set(event.entityId, {});
      }
      for (const entity of document.entities) {
        const source = sources.get(entity.id);
        if (source) source.entityName = entity.name;
      }
      for (const attachment of document.components['spatial-attachment'] ?? []) {
        const source = sources.get(attachment.entityId);
        const targets = attachment.targets;
        if (source && Array.isArray(targets) && targets.length === 1 && targets[0]?.kind === 'tile') source.tileId = targets[0].tileId;
      }
      activeMap = { loadId, document, sources };
    });
    const clearMessages = () => context.services.invoke(LAB_MESSAGE_BAR, 'clear', [channel]);
    let dialogueLoadId: number | undefined;
    const offMap = context.communication.on(dungeonMapChangedEvent, ({ loadId }) => {
      clearMessages();
      if (dialogueLoadId !== undefined && dialogueLoadId !== loadId) {
        dialogueLoadId = undefined;
        context.services.invoke(LAB_DIALOGUE, 'cancel', []);
      }
    });
    const executor = {
      execute(action: ExecutableInteractionAction, input: DungeonMapActionContext): void | Promise<void> {
        if (player.current?.loadId !== input.loadId || assembly.isPaused || context.scheduler.isPaused) {
          throw new Error('当前地图会话未准备好执行动作。');
        }
        const errors = validateDungeonMapAction(action);
        if (errors.length) throw new Error(errors.join('\n'));
        const origin = { sessionId: input.loadId, actorId: input.actorId, source: input.sourceEntityId };
        const showText = (text: string | undefined) => {
          if (text?.trim()) context.services.invoke(LAB_MESSAGE_BAR, 'show', [{
            text: input.actorLabel ? `${input.actorLabel} · ${text}` : text,
            durationSeconds: action.type === 'message' ? action.durationSeconds : undefined, channel,
          }], origin);
        };
        const invokeAction = (id: string, parameters: Readonly<Record<string, unknown>>, successMessage?: string) => {
          const target = typeof parameters.entityId === 'string' ? parameters.entityId : undefined;
          const complete = (accepted: boolean) => {
            if (!accepted) throw new Error(`交互服务指令「${id}」拒绝执行。`);
            if (player.current?.loadId === input.loadId) showText(successMessage);
          };
          const map = activeMap?.loadId === input.loadId ? activeMap : undefined;
          const result = context.services.invokeAction(id, parameters, { ...origin, target, context: {
            mapPresetKey: map?.document.identity.presetKey, ...map?.sources.get(input.sourceEntityId),
            ruleId: input.ruleId, dialoguePresetKey: input.dialoguePresetKey, dialogueNodeId: input.dialogueNodeId,
          } });
          if (typeof result === 'boolean') return complete(result);
          return result.then(complete);
        };
        let text: string | undefined;
        switch (action.type) {
          case 'dialogue': {
            const bindings = { ...action.inputs, ...input.inputs };
            const inputs = Object.fromEntries(Object.entries(bindings).map(([name, value]) => {
              if (typeof value !== 'object') return [name, value];
              if (value.kind === 'shared-variable') return [name, variables.reference(input.loadId, value.variableId)];
              if (activeMap?.loadId !== input.loadId) throw new Error('当前地图会话无法读取对话组件入参。');
              return [name, readDungeonDialogueComponentInput(activeMap.document, input.sourceEntityId, name, value)];
            }));
            const result = context.services.invoke(LAB_DIALOGUE, 'start', [{
              presetKey: action.presetKey, entryNodeId: action.entryNodeId, uiPresetKey: action.uiPresetKey, inputs,
              map: {
                loadId: input.loadId,
                execute: (next, nodeId) => executor.execute(next, { ...input, variableTrace: undefined,
                  dialoguePresetKey: action.presetKey, dialogueNodeId: nodeId }),
                readMemory: context.memory.readScalar,
                readActorAnchor: anchor => readActorAnchor(input.loadId, input.sourceEntityId, anchor),
                addTomlInput: ({ input: name, path, amount }) => {
                  if (activeMap?.loadId !== input.loadId || player.current?.loadId !== input.loadId
                    || assembly.isPaused || context.scheduler.isPaused) {
                    throw new Error('当前地图会话未准备好写入实体组件。');
                  }
                  const binding = Object.hasOwn(bindings, name) ? bindings[name] : undefined;
                  if (typeof binding !== 'object' || binding.kind !== 'entity-component-field') {
                    throw new Error(`对话入参「${name}」没有可写入的实体字段绑定。`);
                  }
                  return addDungeonDialogueTomlValue(activeMap.document, input.sourceEntityId, name, binding, path, amount);
                },
              },
            }], { ...origin, target: `${action.presetKey}/${action.entryNodeId}` });
            dialogueLoadId = input.loadId;
            return result;
          }
          case 'message':
            text = action.text;
            break;
          case 'visual-state': {
            const operation = action.operation ?? 'set';
            const target = { ...origin, target: action.targetEntityId };
            const result = operation === 'set'
              ? context.services.invoke(DUNGEON_VISUAL_OBJECT_CONTROL, 'setState', [action.targetEntityId, action.stateId!], target)
              : context.services.invoke(DUNGEON_VISUAL_OBJECT_CONTROL, 'advanceState', [action.targetEntityId, action.groupId!, operation], target);
            text = action.feedback?.replaceAll('{state}', () => result.label);
            break;
          }
          case 'shared-variable': {
            const change = variables.execute(input.loadId, action);
            if (change) void context.communication.publish(dungeonVariableChangedEvent, {
              loadId: input.loadId, ruleId: input.ruleId, sourceEntityId: input.sourceEntityId, actorId: input.actorId,
              actorLabel: input.actorLabel, variableTrace: input.variableTrace, variableId: action.variableId, ...change,
            }).catch(error => console.error('发布共享变量变化失败。', error));
            break;
          }
          case 'actor-teleport':
          case 'actor-move-step': {
            const commandId = dungeonActorActionOptions.find(option => option.value === action.type)!.commandId;
            const target = { entityId: action.targetEntityId };
            return invokeAction(commandId, action.type === 'actor-teleport'
              ? { ...target, tileId: action.tileId } : { ...target, direction: action.direction });
          }
          case 'service':
            return invokeAction(action.commandId, action.parameters ?? {}, action.successMessage);
        }
        showText(text);
      },
    };
    context.services.set(DUNGEON_MAP_ACTION_EXECUTOR, executor);
    return () => {
      offMap(); offPreparation(); clearMessages();
      context.services.delete(DUNGEON_MAP_ACTION_EXECUTOR);
    };
  },
};
