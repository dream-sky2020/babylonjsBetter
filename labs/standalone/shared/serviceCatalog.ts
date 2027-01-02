import {
  serviceDefaults,
  type ServiceDescriptions,
  type ServiceDescription,
  type ServiceField,
} from '../../kit/serviceActions';

const modules = import.meta.glob<ServiceDescriptions>('../../modules/**/*.service-actions.ts', {
  eager: true,
  import: 'default',
});
export const catalog = new Map<string, ServiceDescription>();
for (const specs of Object.values(modules)) {
  for (const [id, spec] of Object.entries(specs)) {
    if (catalog.has(id)) throw Error('服务指令重复 ' + id);
    catalog.set(id, spec);
  }
}
export const isKnownDungeonService = (id: string) => catalog.has(id);
export function needsReferenceMap(id: string) {
  function usesMap(f: ServiceField): boolean {
    return (
      ['entity', 'actor', 'agent', 'tile'].includes(f.kind) ||
      !!(f.item && usesMap(f.item)) ||
      Object.values(f.fields ?? {}).some(usesMap)
    );
  }
  return Object.values(catalog.get(id)?.fields ?? {}).some(usesMap);
}
export function switchService(previous: string, next: string, parameters?: Record<string, unknown>) {
  if (previous === next || (!catalog.has(previous) && !catalog.has(next))) return parameters;
  const spec = catalog.get(next);
  return spec ? serviceDefaults(spec.fields) : {};
}
