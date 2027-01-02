import type {
  SceneEnvironmentLight,
  SceneEnvironmentModel,
  SceneEnvironmentObject,
  SceneEnvironmentPreset,
  SceneEnvironmentTransformNode,
} from '../scene/sceneEnvironment.types.ts';
import { environmentNodeEntries } from '../scene/sceneEnvironment.hierarchy.ts';
import { parseSceneEnvironmentPreset } from '../scene/sceneEnvironment.parser.ts';

export type VisualObjectDefinition = { followStackPriority?: boolean } & (
  | ({ kind: 'geometry' } & SceneEnvironmentObject)
  | ({ kind: 'model' } & SceneEnvironmentModel)
  | ({ kind: 'transform' } & SceneEnvironmentTransformNode)
  | ({ kind: 'light' } & SceneEnvironmentLight)
);

export function visualKey(object: VisualObjectDefinition) {
  return (object.kind === 'geometry' ? 'object' : object.kind) + ':' + object.id;
}

// Scene files group declarations by type. Entity IDs are local to their component.
export function visualCollection(
  objects: readonly VisualObjectDefinition[],
  key = 'visual',
): SceneEnvironmentPreset {
  const keys = new Map(objects.map((o) => [o.id, visualKey(o)]));
  const collection = {
    presetKey: key,
    name: key,
    clearColor: '#000000',
    transformNodes: [] as SceneEnvironmentTransformNode[],
    lights: [] as SceneEnvironmentLight[],
    models: [] as SceneEnvironmentModel[],
    objects: [] as SceneEnvironmentObject[],
  };
  objects.forEach((o, index) => {
    const parentId = o.parentId ? keys.get(o.parentId) : null;
    if (o.parentId && !parentId) throw Error(o.id + ' 的父节点不存在 ' + o.parentId);
    const row = { ...o, parentId, order: o.order ?? index };
    switch (row.kind) {
      case 'geometry':
        collection.objects.push(row);
        break;
      case 'model':
        collection.models.push(row);
        break;
      case 'light':
        collection.lights.push(row);
        break;
      case 'transform':
        collection.transformNodes.push(row);
        break;
      default:
        throw Error('不支持的视觉对象类型');
    }
  });
  return collection;
}

export function parseVisualCollection(objects: readonly VisualObjectDefinition[], key = 'visual') {
  return parseSceneEnvironmentPreset(visualCollection(objects, key), key);
}

export function visualDeclarations(preset: SceneEnvironmentPreset) {
  return environmentNodeEntries(preset)
    .map(({ id, definition }) => {
      const prefix = id.split(':')[0];
      const parentId = definition.parentId?.slice(definition.parentId.indexOf(':') + 1) ?? null;
      return {
        ...definition,
        kind: prefix === 'object' ? 'geometry' : prefix,
        parentId,
      } as VisualObjectDefinition;
    })
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
