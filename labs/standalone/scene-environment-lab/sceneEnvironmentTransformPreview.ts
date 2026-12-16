import type { SceneEnvironmentPreset } from '../../../core/scene/sceneEnvironment.types.ts';

/** Only fields handled by the adapter's sync may bypass scene creation. */
export function isEnvironmentTransformOnlyChange(previous: SceneEnvironmentPreset, next: SceneEnvironmentPreset): boolean {
  const structure = (preset: SceneEnvironmentPreset) => {
    const withoutTransform = ({ position: _position, rotation: _rotation, scaling: _scaling, ...rest }: { position: unknown; rotation?: unknown; scaling?: unknown }) => rest;
    return JSON.stringify({
      ...preset,
      transformNodes: preset.transformNodes?.map(withoutTransform),
      objects: preset.objects.map(withoutTransform),
      models: preset.models.map(withoutTransform),
      lights: preset.lights.map(definition => {
        if (definition.light.primitive === 'hemispheric') return definition;
        const { position: _position, ...light } = definition.light;
        return { ...definition, light };
      }),
    });
  };
  return structure(previous) === structure(next);
}

/** A resize handle can also translate the pivot to hold the opposite edge still. */
export function singleArrayResize(previous: SceneEnvironmentPreset, next: SceneEnvironmentPreset) {
  if (previous.models.length !== next.models.length) return;
  const index = next.models.findIndex((model, i) => JSON.stringify(model.array) !== JSON.stringify(previous.models[i].array));
  if (index < 0) return;
  const before = previous.models[index], after = next.models[index];
  if (!before.array || !after.array) return;
  const fixed = ({ count, tail, ...rest }: NonNullable<typeof before.array>) => rest;
  if (JSON.stringify(fixed(before.array)) !== JSON.stringify(fixed(after.array))) return;
  const models = [...next.models];
  models[index] = { ...after, position: before.position, array: before.array };
  if (JSON.stringify({ ...next, models }) === JSON.stringify(previous)) return after;
}
