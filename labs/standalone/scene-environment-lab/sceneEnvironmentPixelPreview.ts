import { Color4, MeshBuilder, RenderTargetTexture, ShaderMaterial, Texture, type AbstractMesh, type Scene } from '@babylonjs/core';

// One low-resolution pass per active pixel size, shared by models using that grid.
export function createPixelLayer(scene: Scene, cell: number) {
  const engine = scene.getEngine();
  const size = () => ({
    width: Math.max(1, Math.ceil(engine.getRenderWidth(true) / cell)),
    height: Math.max(1, Math.ceil(engine.getRenderHeight(true) / cell)),
  });
  const target = new RenderTargetTexture('environment-pixel-' + cell, size(), scene, {
    generateMipMaps: false, samplingMode: Texture.NEAREST_SAMPLINGMODE, doNotChangeAspectRatio: true,
  });
  target.clearColor = new Color4(0, 0, 0, 0);
  target.renderList = [];
  target.renderParticles = false;
  target.renderSprites = false;
  target.createDepthStencilTexture(0, false);
  scene.customRenderTargets.push(target);
  const resize = engine.onResizeObservable.add(() => {
    target.resize(size());
    target.createDepthStencilTexture(0, false);
  });
  const material = new ShaderMaterial('environment-pixel-composite', scene, {
    vertexSource: `attribute vec3 position;
      varying vec2 sampleUV;
      void main() {
        sampleUV = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentSource: `precision highp float;
      varying vec2 sampleUV;
      uniform sampler2D pixelColor;
      uniform sampler2D pixelDepth;
      void main() {
        vec4 color = texture2D(pixelColor, sampleUV);
        if (color.a < 0.5) discard;
        gl_FragDepth = texture2D(pixelDepth, sampleUV).r;
        gl_FragColor = vec4(color.rgb, 1.0);
      }`,
  }, { attributes: ['position'], uniforms: [], samplers: ['pixelColor', 'pixelDepth'] }, false);
  material.backFaceCulling = false;
  material.setTexture('pixelColor', target);
  material.onBindObservable.add(() => material.getEffect()?.setDepthStencilTexture('pixelDepth', target));
  const quad = MeshBuilder.CreatePlane('environment-pixel-composite', { size: 2 }, scene);
  quad.material = material;
  quad.isPickable = false;
  quad.doNotSerialize = true;
  quad.alwaysSelectAsActiveMesh = true;
  const masks = new Map<AbstractMesh, number>();
  function releaseExcept(meshes: AbstractMesh[]) {
    const retained = new Set(meshes);
    for (const [mesh, mask] of masks) {
      if (retained.has(mesh)) continue;
      mesh.layerMask = mask;
      masks.delete(mesh);
    }
  }
  function setMeshes(meshes: AbstractMesh[]) {
    for (const mesh of meshes) {
      if (!masks.has(mesh)) masks.set(mesh, mesh.layerMask);
      // Explicit RTT/shadow render lists still draw the mesh. The main camera draws the quad.
      mesh.layerMask = 0;
    }
    target.renderList = meshes;
  }
  return { releaseExcept, setMeshes, dispose() {
    releaseExcept([]);
    engine.onResizeObservable.remove(resize);
    quad.dispose();
    material.dispose();
    target.dispose();
  } };
}
