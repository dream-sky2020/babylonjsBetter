import { groundSamplingModes, type GroundTexture } from './sceneEnvironment.types.ts';
import { parseModelMaterialBindings } from '../model/material/modelMaterialBindings.ts';
import type {
  SceneEnvironmentGeometry,
  SceneEnvironmentLight,
  SceneEnvironmentModel,
  SceneEnvironmentObject,
  SceneEnvironmentPreset,
  SceneEnvironmentPresetLibrary,
  SceneEnvironmentPreviewCamera,
  SceneEnvironmentVector3,
  SceneEnvironmentTransformNode,
  SceneEnvironmentHierarchy,
} from './sceneEnvironment.types';
import { validateEnvironmentHierarchy } from './sceneEnvironment.hierarchy.ts';
import { parseShadowQualityReference } from './shadowQualityPreset.parser.ts';

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const readString = (value: unknown, path: string): string => {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${path} 必须是非空字符串`);
  return value;
};
const readColor = (value: unknown, path: string, alpha = false): string => {
  const color = readString(value, path);
  if (!(alpha ? /^#[0-9a-f]{6}([0-9a-f]{2})?$/i : /^#[0-9a-f]{6}$/i).test(color)) throw new Error(`${path} 必须是 ${alpha ? '#RRGGBB 或 #RRGGBBAA' : '#RRGGBB'}`);
  return color;
};

const readPositiveNumber = (value: unknown, path: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) throw new Error(`${path} 必须是大于 0 的有限数字`);
  return value;
};

const readNonNegativeNumber = (value: unknown, path: string): number => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error(`${path} 必须是大于或等于 0 的有限数字`);
  return value;
};

const readOptionalPositiveNumber = (value: unknown, path: string): number | undefined => (
  value === undefined ? undefined : readPositiveNumber(value, path)
);

const readOptionalBoolean = (value: unknown, path: string): boolean | undefined => {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new Error(`${path} 必须是布尔值`);
  return value;
};

const readVector3 = (value: unknown, path: string): SceneEnvironmentVector3 => {
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error(`${path} 必须是包含三个有限数字的数组`);
  }
  return [value[0] as number, value[1] as number, value[2] as number];
};

const parsePreviewCamera = (value: unknown, path: string): SceneEnvironmentPreviewCamera | undefined => {
  if (value === undefined) return;
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  const { yaw, pitch } = value;
  if (typeof yaw !== 'number' || !Number.isFinite(yaw)) throw new Error(`${path}.yaw 必须是有限弧度`);
  if (typeof pitch !== 'number' || !(pitch > 0 && pitch < 90)) throw new Error(`${path}.pitch 必须在 0° 到 90° 之间`);
  return {
    target: readVector3(value.target, `${path}.target`),
    yaw, pitch,
    orthographicSize: readPositiveNumber(value.orthographicSize, `${path}.orthographicSize`),
  };
};

function parseVisualTexture(texture:unknown,path:string):GroundTexture {
    if (!isRecord(texture)) throw new Error(`${path} 必须是对象`);
    const wrap = texture.wrap as GroundTexture['wrap'];
    if (wrap !== undefined && !['repeat', 'mirror', 'clamp'].includes(wrap)) throw new Error(`${path}.wrap 无效`);
    const sampling = texture.sampling as GroundTexture['sampling'];
    if (sampling !== undefined && !groundSamplingModes.includes(sampling)) throw new Error(`${path}.sampling 无效`);
    for (const key of ['offsetU', 'offsetV', 'rotationDeg']) {
    if (texture[key] !== undefined && !Number.isFinite(texture[key])) throw new Error(`${path}.${key} 必须为有限数字`);
    }
    return {
    path: readString(texture.path, `${path}.path`),
    tileSize: readPositiveNumber(texture.tileSize, `${path}.tileSize`),
    tileDepth: readOptionalPositiveNumber(texture.tileDepth, `${path}.tileDepth`),
    offsetU: texture.offsetU as number | undefined,
    offsetV: texture.offsetV as number | undefined,
    rotationDeg: texture.rotationDeg as number | undefined,
    wrap, sampling,
    mipmaps: readOptionalBoolean(texture.mipmaps, `${path}.mipmaps`),
    };
}

const parseGeometry = (value: unknown, path: string): SceneEnvironmentGeometry => {
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  if (value.primitive === 'ground') {
    const ground: SceneEnvironmentGeometry = {
      primitive: 'ground',
      width: readPositiveNumber(value.width, `${path}.width`),
      height: readPositiveNumber(value.height, `${path}.height`),
    };
    if(value.tiledTexture!==undefined)ground.tiledTexture=parseVisualTexture(value.tiledTexture,path+'.tiledTexture');
    return ground;
  }
  if (value.primitive === 'sphere') {
    if (value.segments !== undefined && (!Number.isInteger(value.segments) || Number(value.segments) < 3)) throw new Error(path + '.segments 必须是至少 3 的整数');
    return { primitive: 'sphere', diameter: readPositiveNumber(value.diameter, path + '.diameter'), segments: value.segments as number | undefined };
  }
  if (value.primitive === 'box') {
    return { primitive: 'box', width: readPositiveNumber(value.width, `${path}.width`), height: readPositiveNumber(value.height, `${path}.height`), depth: readPositiveNumber(value.depth, `${path}.depth`) };
  }
  if (value.primitive === 'cylinder') {
    if (value.tessellation !== undefined && (!Number.isInteger(value.tessellation) || Number(value.tessellation) < 3)) throw new Error(`${path}.tessellation 必须是至少 3 的整数`);
    return {
      primitive: 'cylinder',
      height: readPositiveNumber(value.height, `${path}.height`),
      diameterTop: readNonNegativeNumber(value.diameterTop, `${path}.diameterTop`),
      diameterBottom: readPositiveNumber(value.diameterBottom, `${path}.diameterBottom`),
      tessellation: readOptionalPositiveNumber(value.tessellation, `${path}.tessellation`),
    };
  }
  throw new Error(`${path}.primitive 只允许 ground、box、sphere 或 cylinder`);
};

const parseHierarchy = (value: Record<string, unknown>, path: string): SceneEnvironmentHierarchy => {
  const result: SceneEnvironmentHierarchy = {};
  if (value.enabled !== undefined) result.enabled = readOptionalBoolean(value.enabled, path + ".enabled");
  if (value.parentId !== undefined) result.parentId = value.parentId === null ? null : readString(value.parentId, `${path}.parentId`);
  if (value.order !== undefined) {
    if (typeof value.order !== 'number' || !Number.isFinite(value.order)) throw new Error(`${path}.order 必须是有限数字`);
    result.order = value.order;
  }
  return result;
};

const parseTransformNode = (value: unknown, path: string): SceneEnvironmentTransformNode => {
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  if (value.role !== undefined && (typeof value.role !== 'string' || !['empty', 'rig', 'socket'].includes(value.role))) throw new Error(`${path}.role 只允许 empty、rig 或 socket`);
  return {
    ...parseHierarchy(value, path),
    id: readString(value.id, `${path}.id`), name: readString(value.name, `${path}.name`),
    role: value.role as SceneEnvironmentTransformNode['role'],
    position: readVector3(value.position, `${path}.position`),
    rotation: value.rotation === undefined ? undefined : readVector3(value.rotation, `${path}.rotation`),
    scaling: value.scaling === undefined ? undefined : readVector3(value.scaling, `${path}.scaling`),
  };
};

function parseVisualMaterial(raw: unknown, path: string): SceneEnvironmentObject['material'] {
  if (raw === undefined) return;
  if (!isRecord(raw) || (raw.mode !== undefined && raw.mode !== 'lit' && raw.mode !== 'unlit')) throw Error(path + ' 材质模式无效');
  const alpha = raw.alpha === undefined ? undefined : readNonNegativeNumber(raw.alpha, path + '.alpha');
  if (alpha !== undefined && alpha > 1) throw Error(path + '.alpha 不能超过 1');
  const texture = raw.texture===undefined?undefined:parseVisualTexture(raw.texture,path+'.texture');
  return { mode: raw.mode, alpha, backFaceCulling: readOptionalBoolean(raw.backFaceCulling,path+'.backFaceCulling'),
    emissiveColor: raw.emissiveColor === undefined ? undefined : readColor(raw.emissiveColor, path+'.emissiveColor'),
    texture };
}

const parseObject = (value: unknown, path: string): SceneEnvironmentObject => {
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  const shadow = value.shadow;
  if (shadow !== undefined && !isRecord(shadow)) throw new Error(`${path}.shadow 必须是对象`);
  return {
    ...parseHierarchy(value, path),
    id: readString(value.id, `${path}.id`),
    name: readString(value.name, `${path}.name`),
    ...(value.material === undefined ? {} : {material: parseVisualMaterial(value.material, path + ".material")}),
    geometry: parseGeometry(value.geometry, `${path}.geometry`),
    scaling: value.scaling === undefined ? undefined : readVector3(value.scaling, `${path}.scaling`),
    position: readVector3(value.position, `${path}.position`),
    rotation: value.rotation === undefined ? undefined : readVector3(value.rotation, `${path}.rotation`),
    color: readColor(value.color, `${path}.color`),
    shadow: shadow === undefined ? undefined : {
      cast: readOptionalBoolean(shadow.cast, `${path}.shadow.cast`),
      receive: readOptionalBoolean(shadow.receive, `${path}.shadow.receive`),
    },
  };
};

function parseArray(value: unknown, path: string): SceneEnvironmentModel['array'] {
  if (value === undefined) return;
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  const count = readVector3(value.count, path + '.count');
  if (count.some(n => !Number.isSafeInteger(n) || n < 1) || count[0] * count[1] * count[2] > 1024) {
    throw new Error(`${path} 阵列数量必须为正整数，总数不能超过 1024`);
  }
  const { anchor } = value;
  if (anchor !== undefined && anchor !== 'start' && anchor !== 'center' && anchor !== 'corner' && anchor !== 'bottom') throw new Error(path + '.anchor 无效');
  const { mode } = value;
  if (mode !== undefined && mode !== 'wall' && mode !== 'nine' && mode !== 'slice') throw new Error(path + '.mode 无效');
  if (mode === 'wall' && (count[0] < 3 || count[1] !== 1 || count[2] !== 1)) throw new Error('三段墙至少 3 列，Y、Z 数量须为 1');
  if ((mode === 'nine' || mode === 'slice') && (count[0] < 3 || count[1] !== 1 || count[2] < 3)) throw new Error('九宫格至少 3×3，Y 数量须为 1');
  const tail = value.tail === undefined ? undefined : readVector3(value.tail, path + '.tail');
  if (tail && (!mode || tail.some(n => !(n > 0 && n <= 1)) || tail[1] !== 1 || (mode === 'wall' && tail[2] !== 1)
    || value.step !== undefined || value.gap !== undefined)) throw new Error(path + '.tail 仅适用于自动间距的中段，比例须大于 0 且不超过 1');
  if (mode === 'slice') {
    if (value.parts !== undefined || value.step !== undefined || value.gap !== undefined) throw new Error('单模型切片由原网格计算间距，不能指定外部模块、步长或间隙');
    const raw = value.borders === undefined ? { left: 20, right: 20, near: 20, far: 20 } : value.borders;
    if (!isRecord(raw)) throw new Error(path + '.borders 必须是对象');
    const borders = {
      left: readPositiveNumber(raw.left, path + '.borders.left'), right: readPositiveNumber(raw.right, path + '.borders.right'),
      near: readPositiveNumber(raw.near, path + '.borders.near'), far: readPositiveNumber(raw.far, path + '.borders.far'),
    };
    if (borders.left + borders.right >= 100 || borders.near + borders.far >= 100) throw new Error('切片两侧边宽之和必须小于 100%');
    const fill = value.fill === undefined ? 'repeat' : value.fill;
    if (fill !== 'repeat' && fill !== 'stretch') throw new Error('切片填充仅支持 repeat 或 stretch');
    return { mode, count, anchor, borders, fill, ...(tail && { tail }) };
  }
  if (value.borders !== undefined || value.fill !== undefined) throw new Error('只有单模型切片支持边宽和填充方式');
  const parts: Record<string, string> = {};
  if (value.parts !== undefined) {
    if (!mode || !isRecord(value.parts)) throw new Error(path + '.parts 需要三段墙或九宫格模式');
    const slots = mode === 'wall' ? ['left','right'] : ['left','right','near','far','nearLeft','nearRight','farLeft','farRight'];
    for (const [key, part] of Object.entries(value.parts)) {
      if (!slots.includes(key) || typeof part !== 'string' || !/\.(glb|gltf)(?:[?#].*)?$/i.test(part)) throw new Error(path + '.parts.' + key + ' 模型无效');
      parts[key] = part;
    }
  }
  return { count, anchor, mode, ...(tail && { tail }), parts: value.parts ? parts : undefined,
    step: value.step === undefined ? undefined : readVector3(value.step, path + '.step'),
    gap: value.gap === undefined ? undefined : readVector3(value.gap, path + '.gap'),
  };
}

const parseModel = (value: unknown, path: string): SceneEnvironmentModel => {
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  const animation = value.animation;
  const shadow = value.shadow;
  if (animation !== undefined && !isRecord(animation)) throw new Error(`${path}.animation 必须是对象`);
  if (shadow !== undefined && !isRecord(shadow)) throw new Error(`${path}.shadow 必须是对象`);
  const transparencyPolicy = value.transparencyPolicy;
  if (transparencyPolicy !== undefined && transparencyPolicy !== 'source' && transparencyPolicy !== 'depth-safe-cutout') {
    throw new Error(`${path}.transparencyPolicy 只允许 source 或 depth-safe-cutout`);
  }
  let grid: SceneEnvironmentModel['grid'], uvTile: SceneEnvironmentModel['uvTile'];
  if (value.grid !== undefined) {
    if (!isRecord(value.grid)) throw new Error(path + '.grid 必须是对象');
    const step = readVector3(value.grid.step, path + '.grid.step');
    if (step.some(n => n < 0) || !step.some(n => n > 0)) throw new Error('网格步长不能为负，至少一个轴应大于 0');
    grid = { step, origin: value.grid.origin === undefined ? undefined : readVector3(value.grid.origin, path + '.grid.origin') };
  }
  if (value.uvTile !== undefined) {
    if (!isRecord(value.uvTile)) throw new Error(path + '.uvTile 必须是对象');
    uvTile = { u: readPositiveNumber(value.uvTile.u, path + '.uvTile.u'), v: readPositiveNumber(value.uvTile.v, path + '.uvTile.v') };
  }
  const modelPath = readString(value.modelPath, `${path}.modelPath`);
  if (!/\.(?:glb|gltf)(?:[?#].*)?$/i.test(modelPath)) throw new Error(`${path}.modelPath 只支持 GLB 或 GLTF`);
  return {
    ...parseHierarchy(value, path),
    id: readString(value.id, `${path}.id`),
    name: readString(value.name, `${path}.name`),
    modelPath,
    grid, uvTile,
    array: parseArray(value.array, `${path}.array`),
    materialOverrides: parseModelMaterialBindings(value.materialOverrides),
    position: readVector3(value.position, `${path}.position`),
    rotation: value.rotation === undefined ? undefined : readVector3(value.rotation, `${path}.rotation`),
    scaling: value.scaling === undefined ? undefined : readVector3(value.scaling, `${path}.scaling`),
    transparencyPolicy,
    animation: animation === undefined ? undefined : {
      name: animation.name === undefined ? undefined : readString(animation.name, `${path}.animation.name`),
      autoplay: readOptionalBoolean(animation.autoplay, `${path}.animation.autoplay`),
      loop: readOptionalBoolean(animation.loop, `${path}.animation.loop`),
    },
    shadow: shadow === undefined ? undefined : {
      cast: readOptionalBoolean(shadow.cast, `${path}.shadow.cast`),
      receive: readOptionalBoolean(shadow.receive, `${path}.shadow.receive`),
    },
  };
};

const parseLight = (value: unknown, path: string): SceneEnvironmentLight => {
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  if (!isRecord(value.light)) throw new Error(`${path}.light 必须是对象`);
  const base = {
    ...parseHierarchy(value, path),
    id: readString(value.id, `${path}.id`),
    name: readString(value.name, `${path}.name`),
    intensity: readNonNegativeNumber(value.intensity, `${path}.intensity`),
    color: readColor(value.color, `${path}.color`),
  };
  const light = value.light;
  if (light.primitive === 'hemispheric') {
    if (value.shadow !== undefined) throw new Error(`${path}.shadow 不能用于 hemispheric 光源`);
    return { ...base, light: { primitive: 'hemispheric', direction: readVector3(light.direction, `${path}.light.direction`), groundColor: readColor(light.groundColor, `${path}.light.groundColor`) } };
  }
  if (light.primitive === 'directional') {
    return { ...base, light: { primitive: 'directional', direction: readVector3(light.direction, `${path}.light.direction`), position: light.position === undefined ? undefined : readVector3(light.position, `${path}.light.position`) }, shadow: parseShadowQualityReference(value.shadow, `${path}.shadow`) };
  }
  if (light.primitive === 'point') {
    const shadow = parseShadowQualityReference(value.shadow, `${path}.shadow`);
    return { ...base, light: { primitive: 'point', position: readVector3(light.position, `${path}.light.position`), range: readOptionalPositiveNumber(light.range, `${path}.light.range`) }, shadow };
  }
  throw new Error(`${path}.light.primitive 只允许 hemispheric、directional 或 point`);
};

export const parseSceneEnvironmentPreset = (value: unknown, key: string): SceneEnvironmentPreset => {
  const path = `预设 ${key}`;
  if (!isRecord(value)) throw new Error(`${path} 必须是对象`);
  const presetKey = readString(value.presetKey, `${path}.presetKey`);
  if (presetKey !== key) throw new Error(`${path}.presetKey 必须与配置键一致`);
  if (!Array.isArray(value.lights)) throw new Error(`${path}.lights 必须是数组`);
  if (!Array.isArray(value.objects)) throw new Error(`${path}.objects 必须是数组`);
  if (value.models !== undefined && !Array.isArray(value.models)) throw new Error(`${path}.models 必须是数组`);
  const lights = value.lights.map((item, index) => parseLight(item, `${path}.lights[${index}]`));
  const objects = value.objects.map((item, index) => parseObject(item, `${path}.objects[${index}]`));
  const models = (value.models ?? []).map((item, index) => parseModel(item, `${path}.models[${index}]`));
  if (value.transformNodes !== undefined && !Array.isArray(value.transformNodes)) throw new Error(`${path}.transformNodes 必须是数组`);
  const transformNodes = (value.transformNodes ?? []).map((item, index) => parseTransformNode(item, `${path}.transformNodes[${index}]`));
  if (value.renderWarmup !== undefined && (!isRecord(value.renderWarmup) || typeof value.renderWarmup.enabled !== 'boolean')) {
    throw new Error(`${path}.renderWarmup.enabled 必须是布尔值`);
  }
  const renderWarmup = value.renderWarmup === undefined ? undefined : { enabled: (value.renderWarmup as { enabled: boolean }).enabled };
  const previewCamera = parsePreviewCamera(value.previewCamera, `${path}.previewCamera`);
  const preset = { presetKey, name: readString(value.name, `${path}.name`), clearColor: readColor(value.clearColor, `${path}.clearColor`, true), lights, objects, models, transformNodes,
    ...(renderWarmup ? { renderWarmup } : {}), ...(previewCamera ? { previewCamera } : {}) };
  validateEnvironmentHierarchy(preset);
  return preset;
};

export const parseSceneEnvironmentPresetLibrary = (value: unknown): SceneEnvironmentPresetLibrary => {
  if (!isRecord(value)) throw new Error('场景预设配置根节点必须是对象');
  const resolved: SceneEnvironmentPresetLibrary = Object.create(null);
  const resolving = new Set<string>();
  const resolvePreset = (key: string): SceneEnvironmentPreset => {
    if (resolved[key]) return resolved[key];
    const raw = value[key];
    if (!isRecord(raw)) throw new Error(`预设 ${key} 必须是对象`);
    if (raw.extendsPresetKey === undefined) {
      const preset = parseSceneEnvironmentPreset(raw, key);
      resolved[key] = preset;
      return preset;
    }
    if (resolving.has(key)) throw new Error(`场景预设继承存在循环：${[...resolving, key].join(' -> ')}`);
    resolving.add(key);
    const extendsPresetKey = readString(raw.extendsPresetKey, `预设 ${key}.extendsPresetKey`);
    if (!Object.hasOwn(value, extendsPresetKey)) throw new Error(`预设 ${key} 找不到基础预设 ${extendsPresetKey}`);
    const base = resolvePreset(extendsPresetKey);
    const presetKey = readString(raw.presetKey, `预设 ${key}.presetKey`);
    if (presetKey !== key) throw new Error(`预设 ${key}.presetKey 必须与配置键一致`);
    const shadowOverrides = raw.lightShadowOverrides;
    if (shadowOverrides !== undefined && !isRecord(shadowOverrides)) throw new Error(`预设 ${key}.lightShadowOverrides 必须是对象`);
    const overrideEntries = shadowOverrides === undefined ? [] : Object.entries(shadowOverrides);
    if (raw.lights !== undefined && !Array.isArray(raw.lights)) throw new Error(`预设 ${key}.lights 必须是数组`);
    const declaredLights = raw.lights === undefined ? base.lights : (raw.lights as unknown[]).map((light, index) => parseLight(light, `预设 ${key}.lights[${index}]`));
    const lightIds = new Set(declaredLights.map((light) => light.id));
    overrideEntries.forEach(([lightId]) => {
      if (!lightIds.has(lightId)) throw new Error(`预设 ${key}.lightShadowOverrides 引用了不存在的光源 ${lightId}`);
    });
    const lights = declaredLights.map((light) => {
      if (shadowOverrides === undefined || !(light.id in shadowOverrides)) return light;
      if (!('shadow' in light)) throw new Error(`预设 ${key} 不能为 hemispheric 光源 ${light.id} 覆盖阴影`);
      return {
        ...light,
        shadow: parseShadowQualityReference(shadowOverrides[light.id], `预设 ${key}.lightShadowOverrides.${light.id}`),
      };
    });
    const preset = parseSceneEnvironmentPreset({
      ...base,
      presetKey,
      name: readString(raw.name, `预设 ${key}.name`),
      clearColor: raw.clearColor === undefined ? base.clearColor : readString(raw.clearColor, `预设 ${key}.clearColor`),
      renderWarmup: raw.renderWarmup === undefined ? base.renderWarmup : raw.renderWarmup,
      previewCamera: raw.previewCamera === undefined ? base.previewCamera : raw.previewCamera,
      objects: raw.objects === undefined ? base.objects : raw.objects,
      models: raw.models === undefined ? base.models : raw.models,
      transformNodes: raw.transformNodes === undefined ? base.transformNodes : raw.transformNodes,
      lights,
    }, key);
    resolving.delete(key);
    resolved[key] = preset;
    return preset;
  };
  Object.keys(value).forEach(resolvePreset);
  return resolved;
};
