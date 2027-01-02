import type { LabServiceCallOrigin } from './labServiceRegistry.ts';

export type ServiceField = {
  label: string;
  kind:
    | 'string'
    | 'boolean'
    | 'number'
    | 'integer'
    | 'entity'
    | 'actor'
    | 'agent'
    | 'tile'
    | 'direction'
    | 'controller'
    | 'enum'
    | 'json'
    | 'array'
    | 'object';
  optional?: boolean;
  min?: number;
  max?: number;
  default?: boolean | string | number;
  options?: Record<string, string>;
  item?: ServiceField;
  fields?: Record<string, ServiceField>;
};
export type ServiceDescription = {
  label: string;
  description: string;
  category: string;
  owner: string;
  fields: Record<string, ServiceField>;
  editor?: 'skill-effect';
  validate?: (input: Readonly<Record<string, unknown>>) => string[];
};
export type ServiceDescriptions = Record<string, ServiceDescription>;
type Handler = (
  input: Readonly<Record<string, unknown>>,
  origin: LabServiceCallOrigin,
) => boolean | Promise<boolean>;
export function serviceDefaults(fields: ServiceDescription['fields']) {
  return Object.fromEntries(
    Object.entries(fields)
      .filter(([, f]) => f.default !== undefined)
      .map(([key, f]) => [key, f.default]),
  );
}
export function serviceErrors(
  spec: ServiceDescription,
  input: Readonly<Record<string, unknown>>,
  hasReference?: (kind: 'agent' | 'actor' | 'entity' | 'tile', id: string) => boolean,
) {
  if (spec.validate) return spec.validate(input);
  const errors: string[] = [];
  function check(field: ServiceField, value: unknown, path: string) {
    if (value === undefined) {
      if (field.optional) return;
      value = field.default;
    }
    if (typeof value === 'number' && (value < (field.min ?? -Infinity) || value > (field.max ?? Infinity))) {
      errors.push(path + ' 超出范围 ' + field.min + ' 到 ' + field.max);
      return;
    }
    switch (field.kind) {
      case 'array':
        if (Array.isArray(value) && value.length && field.item) {
          value.forEach((v, i) => check(field.item!, v, path + ' #' + (i + 1)));
          return;
        }
        break;
      case 'json':
      case 'object':
        if (value && typeof value === 'object' && !Array.isArray(value)) {
          for (const [key, f] of Object.entries(field.fields ?? {}))
            check(f, (value as Record<string, unknown>)[key], path + ' / ' + f.label);
          return;
        }
        break;
      case 'boolean':
        if (typeof value === 'boolean') return;
        break;
      case 'number':
        if (Number.isFinite(value)) return;
        break;
      case 'integer':
        if (Number.isSafeInteger(value)) return;
        break;
      default:
        if (
          typeof value === 'string' &&
          value.trim() &&
          value.length <= 256 &&
          (!field.options || Object.hasOwn(field.options, value))
        ) {
          const kind = field.kind;
          if (hasReference && (kind === 'agent' || kind === 'actor' || kind === 'entity' || kind === 'tile')
            && !hasReference(kind, value)) errors.push(path + ' 引用了无效目标 ' + value);
          return;
        }
    }
    errors.push(path + ' 缺失或无效');
  }
  for (const [key, field] of Object.entries(spec.fields)) check(field, input[key], field.label);
  return errors;
}

// Only the owning module installs executable handlers. Editors load descriptions alone.
export function bindServiceActions<T extends ServiceDescriptions>(
  specs: T,
  handlers: Record<keyof T, Handler>,
): Record<string, Handler> {
  return Object.fromEntries(
    Object.entries(specs).map(([id, spec]) => {
      const run = handlers[id];
      if (!run) throw Error('缺少服务实现 ' + id);
      const defaults = serviceDefaults(spec.fields);
      const execute: Handler = (input, origin) => {
        const errors = serviceErrors(spec, input);
        if (errors.length) throw Error(id + ' · ' + errors.join('，'));
        return run({ ...defaults, ...input }, origin);
      };
      return [id, execute];
    }),
  );
}
