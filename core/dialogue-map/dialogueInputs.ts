import { isSharedVariableValueOfType, sharedVariableTypes, type SharedVariableType, type SharedVariableValue } from '../entity/components/shared-variable.component.ts';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH, type DialogueInputBinding, type DialogueScalar, type DialogueTextBinding, type DialogueTextBindings } from './dialogueMap.types.ts';
import { parseDialogueDataValue, readDataPointer } from './dialogueDataText.ts';


export type DialogueSharedVariableReference = Readonly<{
  kind: 'shared-variable'; variableId: string; valueType: SharedVariableType; read(): SharedVariableValue;
}>;
export type DialogueInputs = Readonly<Record<string, SharedVariableValue | DialogueSharedVariableReference>>;
const parsedInputs = new WeakMap<DialogueInputs, Map<string, { text: string; value: unknown }>>();

export function isDialogueFixedInputValue(binding: DialogueInputBinding, value: unknown): boolean {
  return binding.format ? typeof value === 'string' && value.length <= MAX_DIALOGUE_DATA_INPUT_LENGTH
    : isSharedVariableValueOfType(binding.valueType, value);
}

function parseStructuredInput(name: string, text: string, format: 'json' | 'toml'): unknown {
  const { value, error } = parseDialogueDataValue(text, format);
  if (error || value === null || typeof value !== 'object') {
    throw new Error(`对话入参「${name}」需要有效的 ${format.toUpperCase()} 对象或数组。`);
  }
  return value;
}

export function refreshDialogueTomlInput(inputs: DialogueInputs | undefined, name: string, text: string): void {
  const parsed = inputs && parsedInputs.get(inputs);
  if (!parsed?.has(name)) throw new Error(`对话入参「${name}」尚未绑定。`);
  parsed.set(name, { text, value: parseStructuredInput(name, text, 'toml') });
}

export const isDialogueSharedVariableReference = (
  value: DialogueInputs[string] | undefined,
): value is DialogueSharedVariableReference => typeof value === 'object' && value !== null
  && value.kind === 'shared-variable' && typeof value.read === 'function';

export function parseDialogueInputBinding(raw: Record<string, unknown>): DialogueInputBinding {
  const valueType = sharedVariableTypes.find(type => type === raw.valueType);
  if ((raw.kind !== 'value' && raw.kind !== 'shared-variable') || !valueType) throw new Error('对话入参类型无效。');
  const { defaultValue, format } = raw;
  if (format !== undefined && (raw.kind !== 'value' || valueType !== 'string' || (format !== 'json' && format !== 'toml'))) {
    throw new Error('JSON/TOML 格式仅适用于字符串固定入参。');
  }
  const validDefault = format ? typeof defaultValue === 'string' && defaultValue.length <= MAX_DIALOGUE_DATA_INPUT_LENGTH
    : isSharedVariableValueOfType(valueType, defaultValue);
  if (defaultValue !== undefined && (raw.kind !== 'value' || !validDefault)) {
    throw new Error('对话入参默认值必须与固定值类型一致。');
  }
  return { source: 'input', kind: raw.kind, valueType, ...(format === undefined ? {} : { format }),
    ...(defaultValue === undefined ? {} : { defaultValue: defaultValue as SharedVariableValue }) };
}

export function bindDialogueInputs(bindings: DialogueTextBindings | undefined, supplied: DialogueInputs | undefined): DialogueInputs {
  const inputs: Record<string, DialogueInputs[string]> = Object.create(null);
  const parsed = new Map<string, { text: string; value: unknown }>();
  for (const [name, binding] of Object.entries(bindings ?? {})) {
    if (binding.source !== 'input' || binding.local) continue;
    const value = supplied && Object.hasOwn(supplied, name) ? supplied[name] : binding.defaultValue;
    const valid = binding.kind === 'shared-variable'
      ? isDialogueSharedVariableReference(value) && value.valueType === binding.valueType
      : isDialogueFixedInputValue(binding, value);
    if (!valid || value === undefined) throw new Error(`对话入参「${name}」缺失或类型不匹配，需要${binding.valueType}${binding.kind === 'shared-variable' ? '共享变量引用' : '值'}。`);
    inputs[name] = isDialogueSharedVariableReference(value) ? Object.freeze({ ...value }) : value;
    if (binding.format && typeof value === 'string') parsed.set(name, { text: value, value: parseStructuredInput(name, value, binding.format) });
  }
  parsedInputs.set(inputs, parsed);
  return Object.freeze(inputs);
}

export function readDialogueData(inputs: DialogueInputs | undefined, name: string): unknown {
  const [root,...path] = name.split('.');
  const value = inputs && parsedInputs.get(inputs)?.get(root)?.value;
  return path.length ? readDataPointer(value,'/'+path.join('/')) : value;
}

export function readDialogueBinding(
  binding: DialogueTextBinding,
  name: string,
  inputs: DialogueInputs | undefined,
  readMemory?: (key: string, path: readonly string[]) => DialogueScalar | undefined,
): DialogueScalar | undefined {
  if (binding.source !== 'input') return readMemory?.(binding.key, binding.path);
  if (binding.format && name.includes('.')) {
    const [root, ...path] = name.split('.');
    const raw = inputs && Object.hasOwn(inputs, root) ? inputs[root] : binding.defaultValue;
    if (typeof raw !== 'string' || raw.length > MAX_DIALOGUE_DATA_INPUT_LENGTH) return undefined;
    const parsed = inputs ? parsedInputs.get(inputs)?.get(root) : undefined;
    const value = readDataPointer(parsed?.value ?? parseStructuredInput(root, raw, binding.format), `/${path.join('/')}`);
    if (value === null || typeof value === 'string' || typeof value === 'boolean'
      || (typeof value === 'number' && Number.isFinite(value))) return value;
    return undefined;
  }
  const updated = inputs && parsedInputs.get(inputs)?.get(name);
  if (updated) return updated.text;
  const value = inputs && Object.hasOwn(inputs, name) ? inputs[name] : binding.defaultValue;
  return isDialogueSharedVariableReference(value) ? value.read() : value;
}
