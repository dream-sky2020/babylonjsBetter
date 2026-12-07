import { Material, MaterialPluginBase, PBRMaterial, type UniformBuffer } from '@babylonjs/core';

export type PixelStyle = { cell: number; shades: number; texture: number; grain: number };
export const defaultPixelStyle: PixelStyle = { cell: 4, shades: 4, texture: 1, grain: 0.8 };

export const environmentShaderPreviews = {
  pixel: { label: '像素画', shading: 'pixel', outline: false },
  source: { label: '原材质', shading: 'source', outline: false },
  toon: { label: '卡通', shading: 'toon', outline: false },
  outline: { label: '原材质 + 细描边', shading: 'source', outline: true },
  'toon-outline': { label: '卡通 + 细描边', shading: 'toon', outline: true },
  'ink-outline': { label: '黑白漫画 + 细描边', shading: 'ink', outline: true },
} as const;
export type EnvironmentShaderPreview = keyof typeof environmentShaderPreviews;
type PreviewShading = typeof environmentShaderPreviews[EnvironmentShaderPreview]['shading'];

export function canPreviewToon(material: Material | null): boolean {
  return material instanceof PBRMaterial && material.shaderLanguage === 0 && !material.unlit;
}

class EnvironmentToonPreviewPlugin extends MaterialPluginBase {
  constructor(material: Material, ink: boolean) {
    super(material, 'SceneEnvironmentToonPreview', 200, {
      SCENE_ENVIRONMENT_TOON_PREVIEW: true,
      SCENE_ENVIRONMENT_INK_PREVIEW: ink,
    }, true, true);
    this.doNotSerialize = true;
  }

  override getCustomCode(shaderType: string) {
    if (shaderType !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #if defined(SCENE_ENVIRONMENT_TOON_PREVIEW) && !defined(UNLIT)
        float previewLight = dot(diffuseBase * vLightingIntensity.x, vec3(0.2126, 0.7152, 0.0722));
        float previewBlend = smoothstep(0.22, 0.26, previewLight);
        vec3 previewTone = mix(vec3(0.38, 0.43, 0.53), vec3(0.94), previewBlend);
        finalDiffuse = surfaceAlbedo * previewTone * ambientOcclusionForDirectDiffuse;
        #ifdef SPECULARTERM
          finalSpecularScaled *= 0.15;
        #endif
        #endif
      `,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
        #ifdef SCENE_ENVIRONMENT_INK_PREVIEW
        float previewInk = dot(finalColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        finalColor.rgb = vec3(previewInk);
        #endif
      `,
    };
  }
}

class PixelShadingPlugin extends MaterialPluginBase {
  private readonly style: PixelStyle;
  constructor(material: PBRMaterial, style: PixelStyle) {
    super(material, 'SceneEnvironmentPixelPreview', 200, {}, true, true);
    this.style = style;
    this.doNotSerialize = true;
  }
  override getUniforms() {
    return { ubo: [{ name: 'pixelStyle', size: 3, type: 'vec3' }] };
  }
  override bindForSubMesh(buffer: UniformBuffer) {
    buffer.updateFloat3('pixelStyle', this.style.shades, this.style.texture, this.style.grain);
  }
  override getCustomCode(stage: string): Record<string, string> | null {
    if (stage === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: 'varying vec3 pixelRestPosition;',
      CUSTOM_VERTEX_MAIN_BEGIN: 'pixelRestPosition = position;',
    };
    if (stage !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
        varying vec3 pixelRestPosition;
        // Two interleaved Bayer grids. The third axis offsets the pattern on side faces.
        float pixelBayer2(vec3 cell) {
          vec3 bit = mod(cell, 2.0);
          return 2.0 * mod(bit.x + bit.y + bit.z, 2.0) + mod(bit.y + bit.z, 2.0);
        }
        float pixelThreshold(vec3 p) {
          vec3 cell = floor(p);
          return (4.0 * pixelBayer2(cell) + pixelBayer2(floor(cell * 0.5)) + 0.5) / 16.0;
        }`,
      CUSTOM_FRAGMENT_MAIN_BEGIN: `
        // Size grains in low-resolution texels while anchoring both grids in bind space.
        float footprint = max(length(dFdx(pixelRestPosition)), length(dFdy(pixelRestPosition)));
        float grainLod = log2(max(footprint * 1.6, 0.0000001));
        vec3 grainCoord = pixelRestPosition * exp2(-floor(grainLod));
        float grainValue = mix(pixelThreshold(grainCoord), pixelThreshold(grainCoord * 0.5),
                               smoothstep(0.0, 1.0, fract(grainLod))) - 0.5;`,
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: `
        #ifdef ALBEDO
        surfaceAlbedo = mix(vAlbedoColor.rgb, surfaceAlbedo, pixelStyle.y);
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `
        #ifndef UNLIT
        vec3 pixelLight = diffuseBase * vLightingIntensity.x;
        float brightness = max(max(pixelLight.r, pixelLight.g), pixelLight.b);
        float band = floor(clamp(brightness, 0.0, 1.0) * (pixelStyle.x - 1.0) + 0.5 + grainValue * pixelStyle.z) / (pixelStyle.x - 1.0);
        finalDiffuse = surfaceAlbedo * (vec3(0.18, 0.20, 0.24) + 0.82 * band * pixelLight / max(brightness, 0.001)) * ambientOcclusionForDirectDiffuse;
        #ifdef SPECULARTERM
        finalSpecularScaled *= 0.18;
        #endif
        #endif`,
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
        // Retain visible grain on flat and unlit surfaces even within a single light band.
        float pixelPeak = max(max(finalColor.r, finalColor.g), finalColor.b);
        float grainContrast = min(pixelPeak, max(0.0, 1.0 - pixelPeak));
        finalColor.rgb *= 1.0 + 0.65 * grainValue * pixelStyle.z * grainContrast / max(pixelPeak, 0.001);`,
    };
  }
}

export function createPreviewShading(shading: PreviewShading, style = defaultPixelStyle) {
  if (shading === 'source') return null;
  if (shading === 'pixel') return (material: Material) => {
    if (!(material instanceof PBRMaterial)) return;
    if (material.needAlphaBlending()) {
      material.transparencyMode = Material.MATERIAL_ALPHATEST;
    }
    new PixelShadingPlugin(material, style);
  };
  return (material: Material) => {
    if (canPreviewToon(material)) new EnvironmentToonPreviewPlugin(material, shading === 'ink');
  };
}
