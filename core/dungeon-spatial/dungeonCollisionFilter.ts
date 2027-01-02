import type { DungeonCorner } from '../dungeon-space/index.ts';
import type { SpatialBody, SpatialCollider, SpatialState } from './dungeonSpatialState.ts';

export const ALL_COLLISION_LAYERS = 0xffffffff;
export const DEFAULT_COLLISION_LAYER = 1;

export const PLAYER_COLLISION_LAYER = 2;
export const AGENT_COLLISION_LAYER = 4;

export function validateCollisionBits(value: { collisionLayer?: number; collisionMask?: number }): string[] {
  const errors: string[] = [];
  for (const field of ['collisionLayer', 'collisionMask'] as const) {
    const bits = value[field];
    if (bits !== undefined && (!Number.isInteger(bits) || bits < 0 || bits > ALL_COLLISION_LAYERS)) {
      errors.push(`${field} 必须是 32 位无符号整数。`);
    }
  }
  return errors;
}

type Filter = Pick<SpatialCollider, 'collisionLayer' | 'collisionMask' | 'response' | 'enabled'>;

/** Solid contact is symmetric. Only mutual exclusion allows passage. */
export function shouldCollidersCollide(a: Filter, b: Filter): boolean {
  if (a.enabled === false || b.enabled === false || a.response !== 'block' || b.response !== 'block') return false;
  return ((a.collisionMask ?? ALL_COLLISION_LAYERS) & (b.collisionLayer ?? DEFAULT_COLLISION_LAYER)) !== 0
    || ((b.collisionMask ?? ALL_COLLISION_LAYERS) & (a.collisionLayer ?? DEFAULT_COLLISION_LAYER)) !== 0;
}

export function shouldBodiesBlock(state: SpatialState, a: SpatialBody, b: SpatialBody, corner?: DungeonCorner): boolean {
  if (a === b || !a.enabled || !b.enabled) return false;
  for (const left of a.colliderIds) {
    const own = state.colliders.get(left);
    if (!own) continue;
    for (const right of b.colliderIds) {
      const other = state.colliders.get(right);
      if (other && (!corner || !other.openCorners[corner]) && shouldCollidersCollide(own, other)) return true;
    }
  }
  return false;
}
