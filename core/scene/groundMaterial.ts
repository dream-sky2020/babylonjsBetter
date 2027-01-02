import { Color3, StandardMaterial, Texture } from '@babylonjs/core';
import { resolveAppAssetUrl } from '../resources/appAssetUrl.ts';
import type { GroundTexture, SceneEnvironmentInstance, SceneEnvironmentObject } from './sceneEnvironment.types.ts';

type Ground = Extract<SceneEnvironmentObject['geometry'], { primitive: 'ground' }>;
const sources = new WeakMap<StandardMaterial, string>();

export function setGroundUV(texture: Texture, ground: Ground, settings: GroundTexture) {
  texture.wrapU = texture.wrapV = settings.wrap === 'mirror' ? Texture.MIRROR_ADDRESSMODE
    : settings.wrap === 'clamp' ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
  texture.uScale = ground.width / settings.tileSize;
  texture.vScale = ground.height / (settings.tileDepth ?? settings.tileSize);
  texture.uOffset = settings.offsetU ?? 0;
  texture.vOffset = settings.offsetV ?? 0;
  texture.wAng = (settings.rotationDeg ?? 0) * Math.PI / 180;
}

export function samplingMode(settings: GroundTexture) {
  switch (settings.sampling ?? 'nearest') {
    case 'nearest': return settings.mipmaps === false ? Texture.NEAREST_SAMPLINGMODE : Texture.NEAREST_NEAREST_MIPLINEAR;
    case 'bilinear': return Texture.BILINEAR_SAMPLINGMODE;
    default: return settings.mipmaps === false ? Texture.BILINEAR_SAMPLINGMODE : Texture.TRILINEAR_SAMPLINGMODE;
  }
}

export async function prepareGroundImage(settings: GroundTexture, maxSize: number) {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.src = resolveAppAssetUrl(settings.path);
  await image.decode();
  const factor = Number(settings.sampling?.match(/^prescaled-(\d+)x$/)?.[1] ?? 1);
  if (factor === 1) return image.src;
  if (Math.max(image.width, image.height) * factor > maxSize) throw new Error('预放大尺寸超出设备纹理上限');
  const canvas = document.createElement('canvas');
  canvas.width = image.width * factor;
  canvas.height = image.height * factor;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建纹理画布');
  context.imageSmoothingEnabled = false;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

/** UV edits reuse the texture. Replace only this material's owned texture on a source change. */
export function syncGroundMaterial(material: StandardMaterial, object: SceneEnvironmentObject) {
  const {geometry,material:style}=object;
  const color=Color3.FromHexString(object.color);
  const unlit=style?.mode==='unlit';
  material.disableLighting=unlit;
  material.alpha=style?.alpha??1;
  material.backFaceCulling=style?.backFaceCulling??true;
  material.diffuseColor.copyFrom(color);
  material.emissiveColor.copyFrom(style?.emissiveColor ? Color3.FromHexString(style.emissiveColor) : unlit ? color : Color3.Black());
  const ground:Ground=geometry.primitive==='ground'?geometry:{primitive:'ground',width:1,height:1};
  const settings = ground.tiledTexture ?? style?.texture;

  const old = material.diffuseTexture;
  if (!settings) {
    sources.delete(material);
    material.diffuseTexture = null;
    old?.dispose();
    return;
  }
  const key = JSON.stringify([settings.path, settings.sampling ?? 'nearest', settings.mipmaps ?? true]);
  if (sources.get(material) === key && old instanceof Texture) {
    setGroundUV(old, ground, settings);
    return;
  }
  const scene = material.getScene();
  const upscale = settings.sampling?.startsWith('prescaled-');
  const texture = new Texture(upscale ? null : resolveAppAssetUrl(settings.path), scene,
    settings.mipmaps === false, true, samplingMode(settings));
  setGroundUV(texture, ground, settings);
  sources.set(material, key);
  material.diffuseTexture = texture;
  old?.dispose();
  if (upscale) {
    let alive = true;
    texture.onDisposeObservable.addOnce(() => { alive = false; });
    void prepareGroundImage(settings, scene.getEngine().getCaps().maxTextureSize).then(url => {
      if (alive) texture.updateURL(url);
    }).catch(error => {
      if (alive) { console.warn('地面预放大失败，使用原图', error); texture.updateURL(resolveAppAssetUrl(settings.path)); }
    });
  }
}

export function syncGroundObject(instance: SceneEnvironmentInstance, object: SceneEnvironmentObject) {
  const material = instance.groundMeshes?.get('object:' + object.id)?.material;
  if (material instanceof StandardMaterial) syncGroundMaterial(material, object);
}
