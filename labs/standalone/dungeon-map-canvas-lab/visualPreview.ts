import { modelDependencyUrl } from '../../../core/resources/modelDependencyUrl.ts';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { resolveAppAssetUrl } from '../../../core/resources/appAssetUrl.ts';
import type { DungeonEntityVisualDefinition } from '../../../core/dungeon-visual-object/dungeonVisualDocument.ts';

function disposeTree(root: THREE.Object3D) {
  const resources = new Set<{ dispose(): void }>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.Points)) return;
    resources.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      resources.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
    }
    if (node instanceof THREE.SkinnedMesh) resources.add(node.skeleton);
  });
  for (const resource of resources) resource.dispose();
}

// Editor coordinates use X right, Y north, Z up. Babylon local axes are X/Y/Z.
export function previewVisuals(
  def: Pick<DungeonEntityVisualDefinition, 'objects' | 'states'>,
  spacing: readonly number[],
  pitch: number,
  invalidate: () => void,
  helpers = true,
) {
  const root = new THREE.Group(),
    nodes = new Map<string, THREE.Object3D>();
  const replaced = new Set<THREE.Texture>();
  let alive = true;
  root.rotation.x = Math.PI / 2;
  root.scale.set(pitch / spacing[0], pitch / Math.max(...spacing), pitch / spacing[1]);
  const state = def.states?.states.find((s) => s.id === def.states?.initialState);
  for (const item of def.objects) {
    const node = new THREE.Group();
    nodes.set(item.id, node);
    node.visible = state?.enabled[item.id] ?? item.enabled !== false;
    if (item.kind === 'light') {
      if ('position' in item.light && item.light.position) node.position.set(...item.light.position);
      if (helpers)
        node.add(
          new THREE.Mesh(
            new THREE.OctahedronGeometry(0.35),
            new THREE.MeshBasicMaterial({ color: item.color, wireframe: true }),
          ),
        );
      continue;
    }
    node.position.set(...item.position);
    if (item.rotation) node.rotation.set(...item.rotation, 'YXZ');
    if (item.scaling) node.scale.set(...item.scaling);
    if (item.kind === 'model') {
      new GLTFLoader(new THREE.LoadingManager().setURLModifier(modelDependencyUrl)).load(
        resolveAppAssetUrl(item.modelPath),
        (asset) => {
          if (!alive) {
            disposeTree(asset.scene);
            return;
          }
          asset.scene.scale.z *= -1;
          if (item.materialOverrides?.length) {
            const visited = new Set<THREE.MeshStandardMaterial>();
            asset.scene.traverse((mesh) => {
              if (!(mesh instanceof THREE.Mesh)) return;
              for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
                if (!(material instanceof THREE.MeshStandardMaterial) || visited.has(material)) continue;
                visited.add(material);
                const index = asset.parser.associations.get(material)?.materials;
                const binding = item.materialOverrides?.find((row) => row.selector.gltfMaterialIndex === index);
                if (!binding) continue;
                const slots = {
                  baseColor: ['map'],
                  normal: ['normalMap'],
                  emissive: ['emissiveMap'],
                  occlusion: ['aoMap'],
                  metallicRoughness: ['metalnessMap', 'roughnessMap'],
                } as const;
                for (const key of Object.keys(slots) as (keyof typeof slots)[]) {
                  const change = binding.textures?.[key];
                  if (change === undefined) continue;
                  const texture = change
                    ? new THREE.TextureLoader().load(resolveAppAssetUrl(change.path), () => {
                        if (alive) invalidate();
                      })
                    : null;
                  if (texture && change) {
                    texture.flipY = false;
                    if (key === 'baseColor' || key === 'emissive') texture.colorSpace = THREE.SRGBColorSpace;
                    texture.channel = change.uvSet ?? 0;
                    if (change.offset) texture.offset.set(...change.offset);
                    if (change.scale) texture.repeat.set(...change.scale);
                    texture.rotation = change.rotation ?? 0;
                  }
                  for (const slot of slots[key]) {
                    const old = material[slot];
                    if (old) replaced.add(old);
                    material[slot] = texture;
                  }
                }
                if (binding.alphaMode) {
                  material.transparent = binding.alphaMode === 'BLEND';
                  material.alphaTest = binding.alphaMode === 'MASK' ? (binding.alphaCutoff ?? 0.5) : 0;
                }
              }
            });
          }
          node.add(asset.scene);
          invalidate();
        },
        undefined,
        (error) => {
          if (alive) console.warn('模型预览加载失败', item.modelPath, error);
        },
      );
    }
    if (item.kind !== 'geometry') continue;
    const g = item.geometry;
    const shape =
      g.primitive === 'sphere'
        ? new THREE.SphereGeometry(g.diameter / 2, g.segments ?? 12)
        : g.primitive === 'box'
          ? new THREE.BoxGeometry(g.width, g.height, g.depth)
          : g.primitive === 'ground'
            ? new THREE.PlaneGeometry(g.width, g.height).rotateX(-Math.PI / 2)
            : new THREE.CylinderGeometry(g.diameterTop / 2, g.diameterBottom / 2, g.height, g.tessellation);
    const settings = (g.primitive === 'ground' ? g.tiledTexture : undefined) ?? item.material?.texture;
    const map = settings
      ? new THREE.TextureLoader().load(resolveAppAssetUrl(settings.path), () => {
          if (alive) invalidate();
        })
      : null;
    if (map && settings) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT =
        settings.wrap === 'mirror'
          ? THREE.MirroredRepeatWrapping
          : settings.wrap === 'clamp'
            ? THREE.ClampToEdgeWrapping
            : THREE.RepeatWrapping;
      map.repeat.set(
        (g.primitive === 'ground' ? g.width : 1) / settings.tileSize,
        (g.primitive === 'ground' ? g.height : 1) / (settings.tileDepth ?? settings.tileSize),
      );
      map.offset.set(settings.offsetU ?? 0, settings.offsetV ?? 0);
      map.rotation = ((settings.rotationDeg ?? 0) * Math.PI) / 180;
      if (!settings.sampling || settings.sampling === 'nearest') map.magFilter = THREE.NearestFilter;
    }
    const props = {
      color: item.color,
      map,
      transparent: (item.material?.alpha ?? 1) < 1,
      opacity: item.material?.alpha ?? 1,
      side: item.material?.backFaceCulling === false ? THREE.DoubleSide : THREE.FrontSide,
    };
    const material =
      item.material?.mode === 'unlit'
        ? new THREE.MeshBasicMaterial(props)
        : new THREE.MeshStandardMaterial({ ...props, emissive: item.material?.emissiveColor ?? '#000000' });
    node.add(new THREE.Mesh(shape, material));
  }
  for (const item of def.objects) (item.parentId ? nodes.get(item.parentId)! : root).add(nodes.get(item.id)!);
  return {
    root,
    dispose() {
      alive = false;
      for (const t of replaced) t.dispose();
      root.removeFromParent();
      disposeTree(root);
    },
  };
}
