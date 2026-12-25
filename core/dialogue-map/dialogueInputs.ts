import { resolveInput, isReference, isScalar, normalizeInputs } from '../inputs/definitions.js';
import type { SharedVariableType, SharedVariableValue } from '../entity/components/shared-variable.component.ts';
import { MAX_DIALOGUE_DATA_INPUT_LENGTH, type DialogueInputBinding, type DialogueScalar, type DialogueTextBinding, type DialogueTextBindings } from './dialogueMap.types.ts';
import { parseDialogueDataValue, readDataPointer } from './dialogueDataText.ts';


export type DialogueSharedVariableReference = Readonly<{
  kind: 'shared-variable'; variableId: string; valueType: SharedVariableType; read(): SharedVariableValue;
}>;
export type DialogueInputs = Readonly<Record<string, SharedVariableValue | DialogueSharedVariableReference>>;
const parsedInputs = new WeakMap<DialogueInputs, Map<string, { text: string; value: unknown }>>();

export function isDialogueFixedInputValue(binding: DialogueInputBinding, value: unknown): boolean {
  return binding.format ? typeof value === 'string' && value.length <= MAX_DIALOGUE_DATA_INPUT_LENGTH
    : isScalar(binding.valueType, value);
}

function parseStructuredInput(name: string, text: string, format: 'json' | 'toml'): unknown {
  const { value, error } = parseDialogueDataValue(text, format);
  if (error || value === null || typeof value !== 'object') {
    throw new Error(`对话入参「${name}」需要有效的 ${format.toUpperCase()} 对象或数组。`);
  }
  return value;
}

export function bookmarkDialogueData(inputs: DialogueInputs | undefined) {
  const data = inputs && parsedInputs.get(inputs);
  // Structured writes replace entries, so the previous immutable parsed values can be shared.
  const saved = data && new Map(data);
  return () => { if (inputs && saved) parsedInputs.set(inputs,new Map(saved)); };
}

export function refreshDialogueTomlInput(inputs: DialogueInputs | undefined, name: string, text: string): void {
  const parsed = inputs && parsedInputs.get(inputs);
  if (!parsed?.has(name)) throw new Error(`对话入参「${name}」尚未绑定。`);
  parsed.set(name, { text, value: parseStructuredInput(name, text, 'toml') });
}

export const isDialogueSharedVariableReference = (
  value: DialogueInputs[string] | undefined,
): value is DialogueSharedVariableReference => isReference(value);

export function parseDialogueInputBinding(raw: Record<string, unknown>): DialogueInputBinding {
  if (raw.kind !== 'value' && raw.kind !== 'shared-variable') throw Error('对话入参类型无效。');
  return normalizeInputs({ legacy: { type:raw.valueType, format:raw.format, ref:raw.kind === 'shared-variable',
    default:raw.defaultValue, random:raw.random } }).legacy as DialogueInputBinding;
}

export function bindDialogueInputs(bindings: DialogueTextBindings | undefined, supplied: DialogueInputs | undefined, seed = 1): DialogueInputs {
  const inputs: Record<string, DialogueInputs[string]> = Object.create(null);
  const parsed = new Map<string, { text: string; value: unknown }>();
  for (const [name, binding] of Object.entries(bindings ?? {})) {
    if (binding.source !== 'input' || binding.local) continue;
    try {
      const result = resolveInput(name,binding,supplied,seed);
      const raw = result.raw;
      if ('read' in result) {
        inputs[name] = Object.freeze({ kind: 'shared-variable', variableId: raw.variableId, valueType: raw.valueType, read: result.read });
      } else {
        inputs[name] = raw;
        if (binding.format) parsed.set(name, { text: raw, value: result.value });
      }
    } catch (error) {
      throw Error('对话入参「' + name + '」缺失或类型不匹配：' + (error instanceof Error ? error.message : String(error)));
    }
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
