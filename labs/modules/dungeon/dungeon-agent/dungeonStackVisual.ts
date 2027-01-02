import type { Node, Scene, SubMesh } from '@babylonjs/core';
import { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh.js';
import { RenderingGroup } from '@babylonjs/core/Rendering/renderingGroup.js';
import { getDungeonStackAt, type DungeonTraversalStorage } from '../../../../core/dungeon-spatial/dungeonSpatialWorld.ts';
import { peekBucket } from '../../../../core/dungeon-spatial/sparseBuckets.ts';

const owners = new WeakMap<AbstractMesh, string>();

export function identifyStackMesh(mesh: AbstractMesh, entityId: string) {
  owners.set(mesh, entityId);
}

/** Called once per loaded object, never on its shared entity anchor. */
export function identifyStackObject(node: Node, entityId: string, followStackPriority = true, declarations?: ReadonlySet<Node>) {
  if (!followStackPriority) return;
  if (node instanceof AbstractMesh) identifyStackMesh(node, entityId);
  for (const mesh of node.getChildMeshes()) {
    let owner: Node | null = mesh;
    while (owner && owner !== node && !declarations?.has(owner)) owner = owner.parent;
    if (owner === node) identifyStackMesh(mesh, entityId);
  }
}

type Occupancy = Pick<DungeonTraversalStorage, 'actors' | 'occupantIdsByTile'>;

/** Use the same logical occupants for models, sprites and debug markers.
 * Keep Babylon's depth test and default ordering within each layer. */
export function bindDungeonStackVisuals(scene: Scene, current: () => Occupancy | null | undefined) {
  const ranks = new Map<string, number>();
  const rank = (part: SubMesh) => {
    const id = owners.get(part.getMesh());
    return id === undefined ? 0 : ranks.get(id) ?? 0;
  };
  const opaque = (a: SubMesh, b: SubMesh) =>
    rank(a) - rank(b) || RenderingGroup.PainterSortCompare(a, b);
  const transparent = (a: SubMesh, b: SubMesh) =>
    rank(a) - rank(b) || RenderingGroup.defaultTransparentSortCompare(a, b);
  let active = false;
  const observer = scene.onBeforeRenderObservable.add(() => {
    ranks.clear();
    const world = current();
    if (world) for (const actor of world.actors.values()) {
      if (!actor.enabled || actor.kind !== 'agent' || ranks.has(actor.id)) continue;
      if ((peekBucket(world.occupantIdsByTile, actor.tileIndex)?.size ?? 0) < 2) continue;
      const ids = getDungeonStackAt(world, actor.tileIndex);
      if (ids.length > 1) ids.forEach((id, index) => ranks.set(id, index));
    }
    if (active === (ranks.size > 0)) return;
    active = ranks.size > 0;
    // All dungeon character meshes use Babylon's default rendering group.
    if (active) scene.setRenderingOrder(0, opaque, opaque, transparent);
    else scene.setRenderingOrder(0);
  });
  return () => {
    scene.onBeforeRenderObservable.remove(observer);
    if (active) scene.setRenderingOrder(0);
  };
}
