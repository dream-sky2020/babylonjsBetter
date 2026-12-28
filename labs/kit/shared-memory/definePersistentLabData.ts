import { parseDialogueDataValue } from '../../../core/dialogue-map/dialogueDataText.ts';
import { isLabStateJsonValue, type LabState } from '../lab-state/LabState.ts';
import type { LabStateJsonValue } from '../lab-state/labState.types.ts';
import { defineLabMemoryType, defineLabSharedData, type LabMemoryScope } from './LabMemory.ts';

type JsonRecord = { readonly [field: string]: LabStateJsonValue };
type DataSource = { format: 'json' | 'toml'; text: string };

function isRecord(value: unknown): value is JsonRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function matchesDefaults(defaultValue: LabStateJsonValue, value: unknown): boolean {
  if (Array.isArray(defaultValue)) return Array.isArray(value);
  if (isRecord(defaultValue)) {
    return isRecord(value) && Object.entries(defaultValue).every(([key, entry]) =>
      Object.hasOwn(value, key) && matchesDefaults(entry, value[key]));
  }
  return defaultValue === null ? value === null : value !== null && typeof value === typeof defaultValue;
}

function fillDefaults(defaultValue: LabStateJsonValue, saved: LabStateJsonValue): LabStateJsonValue {
  if (!isRecord(defaultValue) || !isRecord(saved)) return saved;
  return {
    ...saved,
    ...Object.fromEntries(Object.entries(defaultValue).map(([key, value]) =>
      [key, Object.hasOwn(saved, key) ? fillDefaults(value, saved[key]) : value])),
  };
}

function parseDefaults(source: DataSource): JsonRecord {
  const { value, error } = parseDialogueDataValue(source.text, source.format);
  if (error) throw new Error(error);
  if (!isRecord(value) || !isLabStateJsonValue(value)) throw new Error('数据声明的根节点必须是可保存的对象。');
  return value;
}

/** Derives a persistent shared record from an object or nested text declaration. */
export function definePersistentLabData<T extends JsonRecord = JsonRecord>(options: {
  key: string;
  label: string;
  typeId: string;
  migrateSaved?: (saved: JsonRecord) => JsonRecord;
  validateFields?: (value: Readonly<T>) => boolean;
} & ({ defaults: T; source?: never } | { source: DataSource; defaults?: never })) {
  const initial = options.source ? parseDefaults(options.source) : options.defaults;
  if (!isRecord(initial) || !isLabStateJsonValue(initial)) {
    throw new Error(`「${options.label}」的默认值必须是可保存的对象。`);
  }
  const defaults = structuredClone(initial);
  const fields = Object.keys(defaults);
  const project = (value: JsonRecord): T =>
    structuredClone(Object.fromEntries(fields.map(field => [field, value[field]]))) as T;
  const type = defineLabMemoryType<T>(options.typeId, (value): value is T =>
    isRecord(value) && isLabStateJsonValue(value) && matchesDefaults(defaults, value) && (options.validateFields?.(value as T) ?? true));
  const definition = defineLabSharedData({
    key: options.key, label: options.label, type,
    create: () => project(defaults),
    inspect: project,
  });

  return Object.freeze({
    ...definition,
    register(
      { memory, labState }: { memory: LabMemoryScope; labState: LabState },
      onRestore?: (value: T) => void,
    ) {
      const data = memory.acquire(definition);
      const state = labState.registerReference({
        moduleId: definition.key,
        key: definition.key,
        version: type.version,
        value: data,
        inspect: ({ current }) => project(current),
        save: {
          serialize: ({ current }) => project(current),
          validate(saved, version) {
            const restored = isRecord(saved) && isLabStateJsonValue(saved) ? fillDefaults(defaults, options.migrateSaved?.(saved) ?? saved) : undefined;
            if (version !== type.version || !type.validate(restored)) {
              throw new Error(`「${definition.label}」的存档版本或字段类型无效。`);
            }
            return project(restored);
          },
          restore(current, saved) {
            current.replace(saved);
            onRestore?.(current.current);
          },
        },
      });
      return { data, markChanged: state.markChanged, unregister: state.unregister };
    },
  });
}
