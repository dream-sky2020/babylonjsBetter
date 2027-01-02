import type { TransformNode, Node, Mesh } from '@babylonjs/core';
import type { ModelEntity } from '../model/types/model.types';
import type { ModelTransparencyPolicy } from '../model/material/applyModelMaterialPolicy';
import type { ShadowQualityReference } from './shadowQualityPreset.types';

export type SceneEnvironmentVector3 = readonly [number, number, number];

export type SceneEnvironmentHierarchy = {
  enabled?: boolean;
  /** Stable, type-prefixed declaration ID. Missing/null means the environment root. */
  parentId?: string | null;
  order?: number;
};

export type SceneEnvironmentTransformNode = SceneEnvironmentHierarchy & {
  id: string;
  name: string;
  role?: 'empty' | 'rig' | 'socket';
  position: SceneEnvironmentVector3;
  rotation?: SceneEnvironmentVector3;
  scaling?: SceneEnvironmentVector3;
};

export const groundSamplingModes = ['nearest', 'bilinear', 'trilinear', 'prescaled-2x', 'prescaled-4x', 'prescaled-8x'] as const;
export type GroundTexture = {
  path: string;
  /** Ground-local width of a repeat. Omit tileDepth for square repeats. */
  tileSize: number;
  tileDepth?: number;
  offsetU?: number;
  offsetV?: number;
  rotationDeg?: number;
  wrap?: 'repeat' | 'mirror' | 'clamp';
  sampling?: typeof groundSamplingModes[number];
  mipmaps?: boolean;
};
export type SceneEnvironmentGeometry =
  | { primitive: 'ground'; width: number; height: number; tiledTexture?: GroundTexture }
  | { primitive: 'sphere'; diameter: number; segments?: number }
  | { primitive: 'box'; width: number; height: number; depth: number }
  | {
      primitive: 'cylinder';
      height: number;
      diameterTop: number;
      diameterBottom: number;
      tessellation?: number;
    };

export type SceneEnvironmentObject = SceneEnvironmentHierarchy & {
  id: string;
  /** 仅供人和编辑器辨认，不参与渲染分派。 */
  name: string;
  geometry: SceneEnvironmentGeometry;
  material?: { mode?: 'lit' | 'unlit'; alpha?: number; emissiveColor?: string; backFaceCulling?: boolean; texture?: GroundTexture };
  position: SceneEnvironmentVector3;
  rotation?: SceneEnvironmentVector3;
  scaling?: SceneEnvironmentVector3;
  color: string;
  shadow?: {
    cast?: boolean;
    receive?: boolean;
  };
};

export type SceneModelArray = {
  count: SceneEnvironmentVector3;
  /** Fraction of the final interior cell on each axis. Omitted for full cells. */
  tail?: SceneEnvironmentVector3;
  /** Local origin-to-origin distance. Omit to measure the normalized model. */
  step?: SceneEnvironmentVector3;
  gap?: SceneEnvironmentVector3;
  anchor?: 'start' | 'center' | 'corner' | 'bottom';
  mode?: 'wall' | 'nine' | 'slice';
  /** Border widths in percent of the normalized source footprint. */
  borders?: { left: number; right: number; near: number; far: number };
  fill?: 'repeat' | 'stretch';
  parts?: Partial<Record<'left' | 'right' | 'near' | 'far' | 'nearLeft' | 'nearRight' | 'farLeft' | 'farRight', string>>;
};

export type SceneEnvironmentModel = SceneEnvironmentHierarchy & {
  array?: SceneModelArray;
  grid?: { step: SceneEnvironmentVector3; origin?: SceneEnvironmentVector3 };
  uvTile?: { u: number; v: number };
  materialOverrides?: import('../model/material/modelMaterialBindings.ts').ModelMaterialBindings;
  id: string;
  name: string;
  modelPath: string;
  position: SceneEnvironmentVector3;
  rotation?: SceneEnvironmentVector3;
  scaling?: SceneEnvironmentVector3;
  transparencyPolicy?: ModelTransparencyPolicy;
  animation?: {
    name?: string;
    autoplay?: boolean;
    loop?: boolean;
  };
  shadow?: {
    cast?: boolean;
    receive?: boolean;
  };
};

type SceneEnvironmentLightBase = SceneEnvironmentHierarchy & {
  id: string;
  name: string;
  intensity: number;
  color: string;
};

export type SceneEnvironmentLightShadow = ShadowQualityReference;

export type SceneEnvironmentLight =
  | (SceneEnvironmentLightBase & {
      light: {
        primitive: 'hemispheric';
        direction: SceneEnvironmentVector3;
        groundColor: string;
      };
    })
  | (SceneEnvironmentLightBase & {
      light: {
        primitive: 'directional';
        direction: SceneEnvironmentVector3;
        position?: SceneEnvironmentVector3;
      };
      shadow?: SceneEnvironmentLightShadow;
    })
  | (SceneEnvironmentLightBase & {
      light: {
        primitive: 'point';
        position: SceneEnvironmentVector3;
        range?: number;
      };
      shadow?: SceneEnvironmentLightShadow;
    });

export type SceneEnvironmentPreviewCamera = {
  target: SceneEnvironmentVector3;
  yaw: number;
  pitch: number;
  orthographicSize: number;
};

export type SceneEnvironmentPreset = {
  /** Missing means disabled. Applied once after final scene settings, before releasing loading gates. */
  renderWarmup?: { enabled: boolean };
  presetKey: string;
  name: string;
  clearColor: string;
  /** Initial orthographic view for the scene editor. Gameplay cameras are independent. */
  previewCamera?: SceneEnvironmentPreviewCamera;
  lights: readonly SceneEnvironmentLight[];
  objects: readonly SceneEnvironmentObject[];
  models: readonly SceneEnvironmentModel[];
  transformNodes?: readonly SceneEnvironmentTransformNode[];
};

export type SceneEnvironmentPresetLibrary = Record<string, SceneEnvironmentPreset>;

export type SceneEnvironmentInstance = {
  presetKey: string;
  root: TransformNode;
  shadowGenerators?: readonly import('@babylonjs/core').ShadowGenerator[];
  models: readonly { definition: SceneEnvironmentModel; entity: ModelEntity }[];
  /** Same declaration and parent, new layout. Prepare offscreen before swapping. */
  replaceArrayModel?(definition: SceneEnvironmentModel, signal: AbortSignal,
    prepare?: (old: ModelEntity, candidate: ModelEntity) => Promise<void>): Promise<void>;
  /** Stable declaration identities; imported render children are intentionally not edit targets. */
  nodes: ReadonlyMap<string, Node>;
  /** Ground visuals are separate from their logical parent so display scaling never stretches children. */
  groundMeshes?: ReadonlyMap<string, Mesh>;
  dispose: () => void;
};
