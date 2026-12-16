import {
  TransformNode,
  type AnimationGroup,
  type Scene
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import { getVisualDeformationRegistry } from '../../render-deformation/visualDeformationRegistry.ts';
import type {
  CreateModelEntityOptions,
  ModelEntity,
  ModelFileFormat
} from '@/core/model/types/model.types.ts';
import { instantiateModelPrefab } from '@/core/model/prefab/modelPrefabCache.ts';
import { createModelMaterialController } from '../material/modelMaterialController.ts';
import { applyModelAssetProfile } from '@/core/model/entity/applyModelAssetProfile.ts';
import { loadModelAssetProfileLibrary } from '@/core/model/preset/modelAssetProfileApi.ts';
import { normalizeModelAssetProfilePath } from '@/core/model/preset/modelAssetProfileValidation.ts';

const getModelFormat = (sourcePath: string): ModelFileFormat => {
  const pathname = sourcePath.split(/[?#]/, 1)[0].toLowerCase();
  if (pathname.endsWith('.glb')) return 'glb';
  if (pathname.endsWith('.gltf')) return 'gltf';
  throw new Error(`不支持的 Babylon 模型格式：${sourcePath}。core/model 当前支持 .glb 和 .gltf。`);
};

const findAnimation = (groups: AnimationGroup[], name?: string): AnimationGroup | null => {
  if (groups.length === 0) return null;
  if (!name) return groups[0];
  const normalizedName = name.toLocaleLowerCase();
  return groups.find((group) => group.name.toLocaleLowerCase() === normalizedName) ?? null;
};

export const createModelEntity = async (
  scene: Scene,
  sourcePath: string,
  options: CreateModelEntityOptions = {}
): Promise<ModelEntity> => {
  getModelFormat(sourcePath);
  const fileName = sourcePath.split('/').pop() ?? sourcePath;
  const root = new TransformNode(options.name ?? `model:${fileName}`, scene);
  root.parent = options.parent ?? null;
  const normalizationRoot = new TransformNode(`${root.name}:asset-profile`, scene);
  normalizationRoot.parent = root;
  const registry = getVisualDeformationRegistry(scene);
  let releasePrefab = () => {};
  let unregisterDeformation = () => {};
  let releaseMaterials = () => {};
  try {
    options.signal?.throwIfAborted();
    const profile = options.applyAssetProfile === false
      ? null : options.assetProfile ?? (await loadModelAssetProfileLibrary())[normalizeModelAssetProfilePath(sourcePath)] ?? null;
    const policy = options.transparencyPolicy ?? profile?.transparencyPolicy;
    const prefabInstance = await instantiateModelPrefab(scene, sourcePath, root.name, {
      hardwareInstances: options.hardwareInstances && !options.uvTile && !options.materialOverrides?.length,
      policy, receiveShadows: options.instanceShadows?.receive, castShadows: options.instanceShadows?.cast,
    });
    releasePrefab = prefabInstance.release;
    options.signal?.throwIfAborted();

    for (const node of prefabInstance.entries.rootNodes) {
      if (!node.parent) node.parent = normalizationRoot;
    }

    let registered = false;
    const registerDeformation = () => {
      if (options.deformation !== false) unregisterDeformation = registry.register({
        root, meshes: prefabInstance.meshes.filter(mesh => mesh.getTotalVertices() > 0), kind: 'model', groupId: 'models', tags: [sourcePath], ...options.deformation,
      });
    };
    const materials = createModelMaterialController(scene, prefabInstance.meshes, policy, apply => {
      if (registered) unregisterDeformation();
      apply();
      if (registered) registerDeformation();
    }, prefabInstance.hardwareInstanced ? { makeUnique: prefabInstance.makeUnique } : undefined, options.uvTile);
    releaseMaterials = materials.dispose;
    await materials.update(options.materialOverrides, options.signal);

    const animationGroups = prefabInstance.entries.animationGroups;
    const skeletons = prefabInstance.entries.skeletons;

    let disposed = false;
    const entity: ModelEntity = {
      materialSlots: materials.describe,
      prepareMaterialBindings: materials.prepare,
      updateMaterialBindings: materials.update,
      root,
      normalizationRoot,
      sourcePath,
      meshes: prefabInstance.meshes,
      transformNodes: prefabInstance.transformNodes,
      skeletons,
      animationGroups,
      playAnimation: (name?: string, loop = true) => {
        const animation = findAnimation(animationGroups, name);
        if (!animation) return null;
        animation.start(loop);
        return animation;
      },
      stopAnimations: () => {
        animationGroups.forEach((animation) => animation.stop());
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        unregisterDeformation();
        materials.dispose();
        prefabInstance.release();
        root.dispose();
      }
    };

    if (profile) applyModelAssetProfile(entity, profile);
    registerDeformation(); registered = true;

    if (options.autoPlayAnimation) {
      entity.playAnimation(typeof options.autoPlayAnimation === 'string'
        ? options.autoPlayAnimation
        : undefined);
    }

    return entity;
  } catch (error) {
    unregisterDeformation();
    releaseMaterials();
    releasePrefab();
    root.dispose();
    throw error;
  }
};
