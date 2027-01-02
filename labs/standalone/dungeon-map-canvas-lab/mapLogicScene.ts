import {
  HemisphericLight,
  StandardMaterial,
  Vector3,
  Color3,
  MeshBuilder,
  Vector2,
  DynamicTexture,
  Texture,
  ShaderMaterial,
  type Scene,
} from '@babylonjs/core';
import { drawDungeonGroundRepeat } from '@/core/ui/dungeon-map-ground';
import { dungeonMapSpaceMetrics, dungeonMapTopologyColors } from '@/core/ui/dungeon-map-space-geometry';
import { elevation, type ViewportIndex } from './mapViewport';
import type { Inputs } from './DungeonMapCanvas3D';

// One ground draw regardless of map area. Edge bands follow the same ratios as CPU picking.
export function logicGround(scene: Scene) {
  const mesh = MeshBuilder.CreateGround('logic-grid', { width: 1, height: 1 }, scene);
  mesh.isPickable = false;
  const shader = new ShaderMaterial(
    'topology',
    scene,
    {
      vertexSource: `precision highp float;
 attribute vec3 position;
 uniform mat4 worldViewProjection;
 uniform vec2 dimensions;
 varying vec2 cell;
 void main(){
 cell=(position.xz+0.5)*dimensions;
 gl_Position=worldViewProjection*vec4(position,1.);
 }`,
      fragmentSource: `precision highp float;
 varying vec2 cell;
 uniform sampler2D ground;
 uniform float offsetUV;
 void main(){
 gl_FragColor=texture2D(ground,cell+vec2(offsetUV));
 }`,
    },
    {
      attributes: ['position'],
      uniforms: ['worldViewProjection', 'dimensions', 'offsetUV'],
      samplers: ['ground'],
    },
  );
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 512;
  const ctx = stamp.getContext('2d')!;
  const texture = new DynamicTexture('logic-tile', stamp, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  shader.setTexture('ground', texture);
  mesh.material = shader;
  let stampKey = '';
  const markers = MeshBuilder.CreateBox('logic-markers', { size: 1 }, scene);
  markers.isPickable = false;
  const light = new HemisphericLight('logic-shading', new Vector3(0.4, 1, -0.5), scene);
  light.groundColor.set(0.32, 0.36, 0.43);
  const material = new StandardMaterial('markers', scene);
  material.specularColor.set(0, 0, 0);
  markers.material = material;
  let previous: ViewportIndex | undefined;
  return (input: Inputs, size: number, index: ViewportIndex) => {
    const enabled = input.markers && size >= 12 && index.items.length > 0;
    markers.setEnabled(enabled);
    if (enabled && previous !== index) {
      previous = index;
      const matrices = new Float32Array(index.items.length * 16),
        colors = new Float32Array(index.items.length * 4);
      index.items.forEach((m, i) => {
        const { mode, direction } = m.location;
        const vertical = direction === 'east' || direction === 'west',
          wide = mode === 'tile' || mode === 'map';
        const width = wide ? 0.37 : direction && !vertical ? 0.61 : 0.13;
        const depth = wide ? 0.37 : vertical ? 0.61 : 0.13;
        matrices.set([width, 0, 0, 0, 0, 0.24, 0, 0, 0, 0, depth, 0, m.x, elevation(m), m.y, 1], i * 16);
        const color = Color3.FromHexString(input.entityTypeColors[m.type] ?? '#83cfff').scale(
          m.disabled ? 0.4 : 1,
        );
        colors.set([color.r, color.g, color.b, 1], i * 4);
      });
      markers.thinInstanceSetBuffer('matrix', matrices, 16);
      markers.thinInstanceSetBuffer('color', colors, 4);
    }
    const { width, height } = input.document.grid;
    mesh.scaling.set(width, 1, height);
    mesh.position.set((width - 1) / 2, 0, (height - 1) / 2);
    shader.setVector2('dimensions', new Vector2(width, height));
    const metrics = dungeonMapSpaceMetrics(
      Math.max(8, input.cellSize),
      input.edgeThicknessRatio,
      input.sharedEdgeThicknessRatio,
    );
    const key = [metrics.cell, metrics.edgeThickness, metrics.gap, input.showGrid].join('/');
    if (stampKey !== key) {
      const scale = stamp.width / metrics.pitch;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.fillStyle = dungeonMapTopologyColors.background;
      ctx.fillRect(0, 0, metrics.pitch, metrics.pitch);
      drawDungeonGroundRepeat(ctx, metrics, input.showGrid);
      texture.update(false);
      shader.setFloat('offsetUV', metrics.gap / (2 * metrics.pitch));
      stampKey = key;
    }
  };
}
