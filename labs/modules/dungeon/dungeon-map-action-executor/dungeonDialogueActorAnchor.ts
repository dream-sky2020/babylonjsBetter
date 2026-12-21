import { Matrix, Vector3 } from '@babylonjs/core';
import type { DialogueActorAnchor } from '@/core/dialogue-map/dialogueMap.types';
import { DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID } from '@/core/dungeon-traversal/dungeonTraversal';
import { mapDungeonDisplayPosition } from '@/core/dungeon-view/dungeonOverheadView';
import type { LabContext } from '@/labs/kit/labKit.types';
import { DUNGEON_AGENT_STATE_MEMORY } from '../dungeon-agent/dungeonAgent.memory';
import { resolveDungeonAgentPose } from '../dungeon-agent/dungeonAgentPose';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from '../dungeon-overhead-view/dungeonOverheadView.references';
import { DUNGEON_PLAYER_STATE_MEMORY } from '../dungeon-runtime/dungeonRuntime.memory';

export function createDungeonDialogueActorAnchor(context: LabContext) {
  const player = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
  const grid = context.memory.acquire(DUNGEON_GRID_MEMORY);
  const agents = context.memory.acquire(DUNGEON_AGENT_STATE_MEMORY);
  const overhead = context.services.get<DungeonOverheadViewService>(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY);
  const worldPoint = Vector3.Zero(), screenPoint = Vector3.Zero();

  return (loadId: number, interactionTarget: string, anchor: DialogueActorAnchor) => {
    const map = grid.current, camera = context.scene.activeCamera;
    if (!map || map.loadId !== loadId || player.current?.loadId !== loadId || !camera) return undefined;
    const entity = anchor.kind === 'entity' ? anchor.entityId.trim()
      : anchor.kind === 'player' ? DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID : interactionTarget;
    let feet: readonly [number, number, number];
    if (entity === DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID) feet = player.current.playerWorldPosition;
    else {
      const data = agents.current;
      const agent = data?.loadId === loadId ? data.agents.get(entity) : undefined;
      if (!agent?.enabled) return undefined;
      const { position } = resolveDungeonAgentPose(agent, map, map.width, map.height);
      feet = [position[0], position[1] + map.tileSize[1] / 2, position[2]];
    }

    const headHeight = Math.min(map.tileSize[0], map.tileSize[2]) * .42;
    worldPoint.copyFromFloats(...mapDungeonDisplayPosition(overhead.displayedView, [feet[0], feet[1] + headHeight, feet[2]]));
    const width = context.engine.getRenderWidth(), height = context.engine.getRenderHeight();
    if (!width || !height) return undefined;
    const viewport = camera.viewport.toGlobal(width, height);
    Vector3.ProjectToRef(worldPoint, Matrix.IdentityReadOnly, context.scene.getTransformMatrix(), viewport, screenPoint);
    const x = screenPoint.x / width, y = screenPoint.y / height;
    if (!Number.isFinite(x + y + screenPoint.z) || screenPoint.z < 0 || screenPoint.z > 1
      || x < 0 || x > 1 || y < 0 || y > 1) return undefined;
    return { x, y };
  };
}
