import type { SpatialBody } from '../dungeon-spatial/dungeonSpatialState.ts';
import type { SpatialPoint } from '../dungeon-spatial/dungeonSpatialState.ts';
import type { DungeonActionEngine } from './dungeonActionEngine.ts';
import type { DungeonMovementDirection } from '../dungeon-movement/dungeonMovement.direction.ts';
import { resolveParameters, type PushMode, type PushParameters } from './pushMotion.ts';

export type PushKinematics = {
  mode: PushMode;
  direction: DungeonMovementDirection;
  speed: number;
  params: PushParameters;
  tiles: number;
  slide: number;
  offset?: SpatialPoint;
  resumed?: boolean;
};
const rank = (body: SpatialBody) => body.pushPolicyOverride?.pushPriority ?? body.pushPriority ?? 0;

// Only actual targets vote. The winning mode owns its timing parameters as a unit.
export function resolveMotion(
  actor: SpatialBody,
  targets: SpatialBody[],
  stay: boolean,
  direction: DungeonMovementDirection,
): PushKinematics {
  let owner = actor;
  let mode = actor.pushPolicyOverride?.pushMode ?? actor.pushMotion?.pushMode ?? 'step';
  for (let i = targets.length - 1; i >= 0; i--) {
    const body = targets[i]!;
    const candidate = body.pushPolicyOverride?.receivedPushMode ?? body.pushMotion?.receivedPushMode;
    if (candidate && candidate !== 'inherit' && rank(body) >= rank(owner)) {
      owner = body;
      mode = candidate;
    }
  }
  const params = resolveParameters(mode, { ...owner.pushMotion, ...owner.pushPolicyOverride });
  if (stay && params.pushFollow) {
    mode = 'step';
    params.pushFollow = false;
    params.pushKeepContact = false;
    params.pushTargetSpeed = 1;
  }
  return {
    mode,
    direction,
    params,
    speed: params.pushSpeed,
    tiles: params.pushGlide ? params.pushSlideTiles : 1,
    slide: 0,
  };
}

type Contact = {
  direction: DungeonMovementDirection;
  targets: string[];
  offset: SpatialPoint;
  remaining: number;
  duration: number;
};
export class PushContacts {
  private readonly active = new Map<string, Contact>();
  matches(actor: SpatialBody, targets: SpatialBody[], direction: DungeonMovementDirection) {
    const contact = this.active.get(actor.id);
    return (
      contact &&
      actor.presentationOffset === contact.offset &&
      contact.remaining === contact.duration &&
      direction === contact.direction &&
      targets.length === contact.targets.length &&
      targets.every((t) => contact.targets.includes(t.id))
    );
  }
  retain(actor: SpatialBody, targets: string[], motion: PushKinematics, seconds: number) {
    const offset = motion.offset!;
    const duration = (Math.hypot(offset.x, offset.y) * seconds) / motion.params.pushReleaseSpeed;
    if (!duration) {
      actor.presentationOffset = undefined;
      return;
    }
    actor.presentationOffset = offset;
    this.active.set(actor.id, { direction: motion.direction, targets, offset, duration, remaining: duration });
  }
  forget(id: string) {
    this.active.delete(id);
  }
  get pending() {
    return this.active.size > 0;
  }
  advance(engine: DungeonActionEngine, dt: number) {
    for (const [id, c] of this.active) {
      const body = engine.traversal.body(id);
      if (!body || body.presentationOffset !== c.offset) {
        this.forget(id);
        continue;
      }
      const ratio = Math.max(0, 1 - dt / c.remaining);
      c.remaining -= dt;
      c.offset = { x: c.offset.x * ratio, y: c.offset.y * ratio };
      body.presentationOffset = ratio ? c.offset : undefined;
      if (!ratio) this.forget(id);
      engine.projectBody(body);
    }
  }
}
