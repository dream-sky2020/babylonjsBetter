import type { GroundTexture, SceneEnvironmentPreset } from '../scene/sceneEnvironment.types.ts';
import { parseSceneEnvironmentPreset } from '../scene/sceneEnvironment.parser.ts';
import { environmentTarget } from './sceneEnvironmentFields.ts';

export type GroundFields = { color: string; tiledTexture?: GroundTexture };
export function readGround(preset: SceneEnvironmentPreset, id: string): GroundFields {
  const target = environmentTarget(preset, id);
  const geometry = target.geometry as { primitive: string; tiledTexture?: GroundTexture };
  if (!id.startsWith('object:') || geometry?.primitive !== 'ground') throw new Error('请选择地面对象');
  return { color: target.color as string, tiledTexture: geometry.tiledTexture };
}

export function editGround(preset: SceneEnvironmentPreset, id: string, fields: GroundFields) {
  readGround(preset, id);
  const next = structuredClone(preset);
  const target = environmentTarget(next, id);
  target.color = fields.color;
  const geometry = target.geometry as { tiledTexture?: GroundTexture };
  if (fields.tiledTexture) geometry.tiledTexture = fields.tiledTexture;
  else delete geometry.tiledTexture;
  return parseSceneEnvironmentPreset(next, preset.presetKey);
}

export function isGroundMaterialOnlyChange(previous: SceneEnvironmentPreset, next: SceneEnvironmentPreset) {
  if (previous === next || previous.objects.length !== next.objects.length) return false;
  let changed = false;
  const objects = next.objects.map((object, index) => {
    const before = previous.objects[index];
    if (before.geometry.primitive !== 'ground' || object.geometry.primitive !== 'ground') return object;
    if (before.color !== object.color || JSON.stringify(before.geometry.tiledTexture) !== JSON.stringify(object.geometry.tiledTexture)) changed = true;
    return { ...object, color: before.color, geometry: { ...object.geometry, tiledTexture: before.geometry.tiledTexture } };
  });
  return changed && JSON.stringify({ ...next, objects }) === JSON.stringify(previous);
}
