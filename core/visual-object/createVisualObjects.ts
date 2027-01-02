import type { AbstractMesh, Node, Scene, TransformNode, ShadowGenerator } from '@babylonjs/core';
import { createVisualCollectionAsync, type CreateSceneEnvironmentOptions } from './createVisualCollection.ts';
import { parseVisualCollection, visualKey, type VisualObjectDefinition } from './visualObjects.ts';

export async function createVisualObjects(
  scene: Scene,
  parent: TransformNode,
  objects: readonly VisualObjectDefinition[],
  options: Pick<CreateSceneEnvironmentOptions, 'signal' | 'shadowQualityPresets' | 'shadowQualityTier'> & {
    shadowGenerators?: readonly ShadowGenerator[];
  },
) {
  const preset = parseVisualCollection(objects, parent.name);
  const instance = await createVisualCollectionAsync(scene, preset, {
    ...options,
    staged: true,
    entityVisual: true,
  });
  const casters = new Set<AbstractMesh>();
  const dispose = () => {
    for (const generator of options.shadowGenerators ?? [])
      for (const mesh of casters) generator.removeShadowCaster(mesh, false);
    casters.clear();
    instance.dispose();
  };
  try {
    options.signal?.throwIfAborted();
    instance.root.parent = parent;
    const nodes = new Map<string, Node>();
    for (const object of objects) {
      const node = instance.nodes.get(visualKey(object))!;
      node.name = parent.name.replace(/^visual-entity:/, '') + ':' + object.id;
      nodes.set(object.id, node);
      if (object.kind === 'geometry' && object.shadow?.cast)
        casters.add(instance.groundMeshes?.get(visualKey(object)) ?? (node as AbstractMesh));
      if (object.kind === 'model' && object.shadow?.cast) {
        const model = instance.models.find((m) => m.definition.id === object.id);
        for (const mesh of model?.entity.meshes ?? []) casters.add(mesh);
      }
    }
    for (const generator of options.shadowGenerators ?? [])
      for (const mesh of casters) generator.addShadowCaster(mesh, false);
    instance.root.setEnabled(true);
    return {
      root: instance.root,
      declaredNodes: new Set(nodes.values()),
      get: (id: string) => nodes.get(id),
      setEnabled(id: string, enabled: boolean) {
        const node = nodes.get(id);
        if (!node) throw Error('不存在视觉对象 ' + id);
        node.setEnabled(enabled);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
