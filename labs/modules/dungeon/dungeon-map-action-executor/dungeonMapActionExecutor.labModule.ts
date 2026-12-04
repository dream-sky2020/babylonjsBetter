import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import { dungeonActorActionOptions } from '@/core/dungeon-interaction/dungeonActorAction';
import { validateDungeonMapAction, type ExecutableInteractionAction } from '@/core/entity/components/event.component';
import { DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import { DUNGEON_PLAYER_STATE_MEMORY } from '../dungeon-runtime/dungeonRuntime.memory';
import { LAB_MESSAGE_BAR } from '@/labs/modules/shared/message-bar/messageBar.service';
import { LAB_DIALOGUE } from '@/labs/modules/shared/dialogue/dialogue.service';
import { DUNGEON_VISUAL_OBJECT_CONTROL } from '../dungeon-visual-object-control/dungeonVisualObjectControl.labModule';
import { createDungeonSharedVariableRuntime } from './dungeonSharedVariableRuntime';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import type { LabModule } from '@/labs/kit';
import { dungeonVariableChangedEvent, type DungeonMapActionContext } from './dungeonMapActionExecutor.protocol';
export { dungeonVariableChangedEvent, type DungeonMapActionContext } from './dungeonMapActionExecutor.protocol';
export const DUNGEON_MAP_ACTION_EXECUTOR = createServiceToken<{
  execute(action: ExecutableInteractionAction, input: DungeonMapActionContext): void | Promise<void>;
}>('dungeon:map-action-executor');

export const dungeonMapActionExecutorLabModule: LabModule = {
  id: 'dungeon-map-action-executor',
  dependencies: ['dungeon-map-loader', 'message-bar', 'dungeon-visual-object-control'],
  events: [{ definition: dungeonVariableChangedEvent, publishes: true }],
  setup(context) {
    const assembly = context.services.get(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY);
    const player = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
    const variables = createDungeonSharedVariableRuntime(context.memory);
    const channel = 'dungeon-interaction';
    const offPreparation = assembly.registerPreparation('dungeon-map-action-executor',
      runtime => variables.prepare(runtime.map.document), variables.commit);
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
          const result = context.services.invokeAction(id, parameters, { ...origin, target });
          if (typeof result === 'boolean') return complete(result);
          return result.then(complete);
        };
        let text: string | undefined;
        switch (action.type) {
          case 'dialogue': {
            const inputs = Object.fromEntries(Object.entries({ ...action.inputs, ...input.inputs }).map(([name, value]) =>
              [name, typeof value === 'object' ? variables.reference(input.loadId, value.variableId) : value]));
            const result = context.services.invoke(LAB_DIALOGUE, 'start', [{
              presetKey: action.presetKey, entryNodeId: action.entryNodeId, uiPresetKey: action.uiPresetKey, inputs,
              map: {
                loadId: input.loadId,
                execute: next => executor.execute(next, { ...input, variableTrace: undefined }),
                readMemory: context.memory.readScalar,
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
