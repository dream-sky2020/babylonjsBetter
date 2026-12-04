import { isSharedVariableValueOfType, sharedVariableTypes, type SharedVariableType, type SharedVariableValue } from '../entity/components/shared-variable.component.ts';
import type { DialogueInputBinding, DialogueScalar, DialogueTextBinding, DialogueTextBindings } from './dialogueMap.types.ts';

export type DialogueSharedVariableReference = Readonly<{
  kind: 'shared-variable'; variableId: string; valueType: SharedVariableType; read(): SharedVariableValue;
}>;
export type DialogueInputs = Readonly<Record<string, SharedVariableValue | DialogueSharedVariableReference>>;

export const isDialogueSharedVariableReference = (
  value: DialogueInputs[string] | undefined,
): value is DialogueSharedVariableReference => typeof value === 'object' && value !== null
  && value.kind === 'shared-variable' && typeof value.read === 'function';

export function parseDialogueInputBinding(raw: Record<string, unknown>): DialogueInputBinding {
  const valueType = sharedVariableTypes.find(type => type === raw.valueType);
  if ((raw.kind !== 'value' && raw.kind !== 'shared-variable') || !valueType) throw new Error('对话入参类型无效。');
  const { defaultValue } = raw;
  if (defaultValue !== undefined && (raw.kind !== 'value' || !isSharedVariableValueOfType(valueType, defaultValue))) {
    throw new Error('对话入参默认值必须与固定值类型一致。');
  }
  return { source: 'input', kind: raw.kind, valueType, ...(defaultValue === undefined ? {} : { defaultValue: defaultValue as SharedVariableValue }) };
}

export function bindDialogueInputs(bindings: DialogueTextBindings | undefined, supplied: DialogueInputs | undefined): DialogueInputs {
  const inputs: Record<string, DialogueInputs[string]> = Object.create(null);
  for (const [name, binding] of Object.entries(bindings ?? {})) {
    if (binding.source !== 'input') continue;
    const value = supplied && Object.hasOwn(supplied, name) ? supplied[name] : binding.defaultValue;
    const valid = binding.kind === 'shared-variable'
      ? isDialogueSharedVariableReference(value) && value.valueType === binding.valueType
      : isSharedVariableValueOfType(binding.valueType, value);
    if (!valid || value === undefined) throw new Error(`对话入参「${name}」缺失或类型不匹配，需要${binding.valueType}${binding.kind === 'shared-variable' ? '共享变量引用' : '值'}。`);
    inputs[name] = isDialogueSharedVariableReference(value) ? Object.freeze({ ...value }) : value;
  }
  return Object.freeze(inputs);
}

export function readDialogueBinding(
  binding: DialogueTextBinding,
  name: string,
  inputs: DialogueInputs | undefined,
  readMemory?: (key: string, path: readonly string[]) => DialogueScalar | undefined,
): DialogueScalar | undefined {
  if (binding.source !== 'input') return readMemory?.(binding.key, binding.path);
  const value = inputs && Object.hasOwn(inputs, name) ? inputs[name] : binding.defaultValue;
  return isDialogueSharedVariableReference(value) ? value.read() : value;
}
