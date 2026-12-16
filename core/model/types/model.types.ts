import type {
  AbstractMesh,
  AnimationGroup,
  Scene,
  Skeleton,
  TransformNode
} from '@babylonjs/core';
import type { ModelTransparencyPolicy } from '@/core/model/material/applyModelMaterialPolicy.ts';
import type { ModelMaterialBindings } from '../material/modelMaterialBindings.ts';
import type { ModelMaterialPreview, PreparedModelMaterials } from '../material/modelMaterialController.ts';
import type { VisualDeformationMetadata } from '../../render-deformation/visualDeformationRegistry.ts';
import type { ModelAssetProfile } from '@/core/model/types/model-asset-profile.types.ts';

export type ModelFileFormat = 'glb' | 'gltf';

export type CreateModelEntityOptions = {
  hardwareInstances?: boolean;
  uvTile?: { u: number; v: number };
  instanceShadows?: { receive: boolean; cast: boolean };
  materialOverrides?: ModelMaterialBindings;
  signal?: AbortSignal;
  /** Attach before asynchronous preparation so staged scenes can keep models hidden. */
  parent?: TransformNode;
  /** Optional stable display identity; false excludes this model from visual deformation. */
  deformation?: VisualDeformationMetadata | false;
  name?: string;
  autoPlayAnimation?: boolean | string;
  /** 默认使用深度安全的裁切透明；真正的玻璃/半透明模型可指定 source。 */
  transparencyPolicy?: ModelTransparencyPolicy;
  /** 默认读取全局模型资产配置；校准 Lab 可关闭以测量原始模型。 */
  applyAssetProfile?: boolean;
  /** 显式覆盖全局模型资产配置。 */
  assetProfile?: ModelAssetProfile;
};

export type ModelEntity = {
  materialSlots: () => { gltfMaterialIndex: number; name: string; textures: Record<string, string | null> }[];
  /** Omit preview to retain the runtime effect, or pass null to restore source shading. */
  prepareMaterialBindings: (bindings?: ModelMaterialBindings, signal?: AbortSignal, preview?: ModelMaterialPreview | null) => Promise<PreparedModelMaterials>;
  updateMaterialBindings: (bindings?: ModelMaterialBindings, signal?: AbortSignal) => Promise<void>;
  root: TransformNode;
  /** 位于实例 root 下，仅承载模型资产级的统一缩放、旋转与原点修正。 */
  normalizationRoot: TransformNode;
  sourcePath: string;
  meshes: AbstractMesh[];
  transformNodes: TransformNode[];
  skeletons: Skeleton[];
  animationGroups: AnimationGroup[];
  playAnimation: (name?: string, loop?: boolean) => AnimationGroup | null;
  stopAnimations: () => void;
  dispose: () => void;
};

export type ModelLoader = (
  scene: Scene,
  sourcePath: string,
  options?: CreateModelEntityOptions
) => Promise<ModelEntity>;
