import { type LabServiceScope } from '@/labs/kit/labServiceRegistry';
import { isEffectAction } from '../../../../core/skill-effect/actions.ts';
import { createCalculationState } from '@/core/dialogue-map/dialogueRandom';
import { calculationContext } from '@/core/dialogue-map/dialogueCalculation';
import { isDialogueSharedVariableReference, refreshDialogueTomlInput } from '@/core/dialogue-map/dialogueInputs';
import type { DialogueFlowInstruction } from '@/core/dialogue-runtime/DialogueSession';
import type { DialogueComparison, DialogueCondition, DialogueValue } from '@/core/dialogue-map/dialogueMap.types';
import type { LabCommunicationScope } from '@/labs/kit/labCommunication';
import { createLabEvent, LabCommunicationError } from '@/labs/kit/labCommunication.types';
import type { DialogueStartOptions } from './dialogue.service';
import { evaluateDialogueFormula } from '@/core/dialogue-map/dialogueFormula';

function readField(value: unknown, field: string): unknown {
  return value && typeof value === 'object' && Object.hasOwn(value, field) ? (value as Record<string, unknown>)[field] : undefined;
}

export function resolveValue(value: DialogueValue, request: DialogueStartOptions): unknown {
  if (value.type === 'literal') return value.value;
  if (value.type === 'expression') throw Error('参数表达式尚未求值。');
  const current = request.map?.readMemory(value.key, value.path);
  if (current === undefined) throw new Error(`对话共享内存字段不可读：${[value.key, ...value.path].join('.')}`);
  return current;
}

function compare(left: unknown, operator: DialogueComparison['operator'], right: unknown): boolean {
  if (left === undefined || right === undefined || typeof left !== typeof right) return false;
  if (operator === 'eq') return left === right;
  if (operator === 'ne') return left !== right;
  if (typeof left !== 'number' || typeof right !== 'number') return false;
  switch (operator) {
    case 'gt': return left > right;
    case 'gte': return left >= right;
    case 'lt': return left < right;
    case 'lte': return left <= right;
  }
}

function evaluateCondition(condition: DialogueCondition, request: DialogueStartOptions): boolean {
  const matches = ({ left, operator, right }: DialogueComparison) => compare(resolveValue(left, request), operator, resolveValue(right, request));
  if (condition.type === 'compare') return matches(condition);
  return condition.type === 'all' ? condition.conditions.every(matches) : condition.conditions.some(matches);
}

export function validateDialogueEffect(instruction: DialogueFlowInstruction, request: DialogueStartOptions, invoke?: LabServiceScope['invokeAction']): void {
  if (invoke && instruction.kind === 'action' && instruction.action.type === 'service' && isEffectAction(instruction.action.commandId)) return;
  if (instruction.kind === 'action' && !request.map) throw new Error(`节点“${instruction.id}”需要当前地牢地图提供动作执行能力。`);
  if (instruction.kind === 'action' && instruction.action.type === 'toml-input-add' && !request.map?.addTomlInput) {
    throw new Error(`节点“${instruction.id}”需要可写入的实体 TOML 入参。`);
  }
}

export function resolveDialogueCondition(
  instruction: Extract<DialogueFlowInstruction, { kind: 'condition' }>,
  request: DialogueStartOptions,
  readMemory = request.map?.readMemory,
): string | undefined {
  const context = calculationContext(request.calculation ??= createCalculationState(request.seed,request.worldSeed),
    instruction.id,request.inputs,readMemory,request.onCalculation);
  const result = 'formula' in instruction
    ? evaluateDialogueFormula(instruction.formula,context.read,context.call)
    : evaluateCondition(instruction.condition, request);
  const branch = result ? 'true' : 'false';
  const port = Object.keys(instruction.branches).find(id => instruction.branches[id] === branch);
  return port ? instruction.routes[port] : undefined;
}

export async function runDialogueEffect(
  communication: LabCommunicationScope,
  instruction: DialogueFlowInstruction,
  request: DialogueStartOptions,
  signal: AbortSignal,
  readMemory = request.map?.readMemory,
  invoke?: LabServiceScope['invokeAction'],
): Promise<string | undefined> {
  if (instruction.kind === 'calculate') throw Error('计算节点由对话会话执行。');
  if (instruction.kind === 'action') {
    const action = instruction.action;
    if (action.type === 'toml-input-add') {
      signal.throwIfAborted();
      if (!request.map?.addTomlInput) throw new Error(`对话入参「${action.input}」无法写回实体。`);
      refreshDialogueTomlInput(request.inputs, action.input, request.map.addTomlInput(action));
    } else if (action.type === 'shared-variable-input') {
      const { input, ...operation } = action;
      const reference = request.inputs?.[input];
      if (!isDialogueSharedVariableReference(reference)) throw new Error(`对话入参「${input}」缺少共享变量引用。`);
      reference.read();
      await request.map!.execute({ ...operation, type: 'shared-variable', variableId: reference.variableId });
    } else if (!request.map && action.type === 'service' && isEffectAction(action.commandId) && invoke) {
      signal.throwIfAborted();
      if (!await invoke(action.commandId, action.parameters ?? {}, { source: instruction.id, context: { dialoguePresetKey: request.presetKey, dialogueNodeId: instruction.id } })) {
        throw Error('服务调用未完成 ' + action.commandId);
      }
    } else if (action.type === 'service') await request.map!.execute(action, instruction.id);
    else await request.map!.execute(action);
    return instruction.next;
  }
  if (instruction.kind === 'condition') return resolveDialogueCondition(instruction, request, readMemory);
  if (instruction.mode === 'send') {
    for (const event of instruction.events) {
      signal.throwIfAborted();
      const payload = Object.fromEntries(Object.entries(event.payload ?? {}).map(([key, value]) => [key, resolveValue(value, request)]));
      await communication.publish(createLabEvent<typeof payload>(event.eventType, event.version), payload, { correlationId: event.correlationId });
    }
    return instruction.next;
  }
  const [event] = instruction.events;
  const { filters, correlationId, sourceModuleId, timeoutMs } = instruction.wait;
  const expected = filters.map(filter => ({ ...filter, expected: resolveValue(filter.value, request) }));
  try {
    await communication.waitFor(createLabEvent<unknown>(event.eventType, event.version), {
      signal, timeoutMs,
      predicate(payload, message) {
        if (sourceModuleId && sourceModuleId !== message.sourceModuleId || correlationId && correlationId !== message.correlationId) return false;
        const eventLoadId = readField(payload, 'loadId');
        if (request.map && eventLoadId !== undefined && eventLoadId !== request.map.loadId) return false;
        return expected.every(({ field, operator, expected }) => compare(readField(payload, field), operator, expected));
      },
    });
    return instruction.next;
  } catch (error) {
    if (error instanceof LabCommunicationError && error.code === 'TIMEOUT' && instruction.timeout) return instruction.timeout;
    throw error;
  }
}
