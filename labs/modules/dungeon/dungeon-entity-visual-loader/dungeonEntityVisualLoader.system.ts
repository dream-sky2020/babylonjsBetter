import { identifyStackObject } from '../dungeon-agent/dungeonStackVisual';
import { TransformNode } from '@babylonjs/core';
import { createVisualObjects } from '@/core/visual-object/createVisualObjects';
import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import { readDungeonEntityVisuals, type DungeonEntityVisualDefinition } from '@/core/dungeon-visual-object/dungeonVisualDocument';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';
import { mapDungeonDisplayPosition, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView';
import type { LabModule } from '@/labs/kit';
import { DUNGEON_AGENT_STATE_MEMORY } from '../dungeon-agent/dungeonAgent.memory';
import { resolveDungeonAgentPose } from '../dungeon-agent/dungeonAgentPose';
import { dungeonAgentsLoadedEvent } from '../dungeon-agent/dungeonAgent.protocol';
import { DUNGEON_MAP_VISUAL_PREPARATION, type DungeonMapVisualCandidate } from '../dungeon-map-loader/dungeonMapVisualPreparation';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from '../dungeon-overhead-view/dungeonOverheadView.references';

type LoadedVisual = { defaultEnabled: boolean; setEnabled(enabled: boolean): void };
export type DungeonLoadedVisualEntities = ReadonlyMap<string, {
  definition: DungeonEntityVisualDefinition;
  objects: ReadonlyMap<string, LoadedVisual>;
}>;
export const DUNGEON_ENTITY_VISUALS = createServiceToken<{
  current(): DungeonLoadedVisualEntities | undefined;
  initializeWith(initialize: (entities: DungeonLoadedVisualEntities) => void): () => void;
}>('dungeon:entity-visuals');

export const setupDungeonEntityVisualLoaderSystem: LabModule['setup'] = context => {
  const map = context.services.get(DUNGEON_MAP_VISUAL_PREPARATION);
  const overhead = context.services.get<DungeonOverheadViewService>(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY);
  const agentState = context.memory.acquire(DUNGEON_AGENT_STATE_MEMORY);
  const sessions = new Map<number, DungeonLoadedVisualEntities>();
  const initializers = new Set<(entities: DungeonLoadedVisualEntities) => void>();
  const releases = new Set<() => void>();

  async function prepare({ loadId, document, layout, root, signal, shadowQualityPresets,shadowGenerators }: DungeonMapVisualCandidate) {
    const { definitions, errors } = readDungeonEntityVisuals(document);
    if (errors.length) throw new Error(errors.join('\n'));
    const entities = new Map<string, { definition: DungeonEntityVisualDefinition; objects: Map<string, LoadedVisual> }>();
    if (!definitions.size) return;
    const group = new TransformNode(`entity-visuals:${loadId}`, context.scene);
    group.parent = root;
    const placements: { root: TransformNode; position: [number, number, number] }[] = [];
    const rawAnchors = new Set<TransformNode>();
    const gridAnchors = new Set<TransformNode>();
    const movingAnchors = new Map<string, TransformNode>();
    const { width, height } = document.grid;
    const resources: (() => void)[] = [];
    const syncView = (view: ResolvedDungeonView | null) => {
      for (const anchor of gridAnchors) anchor.scaling.set(view?.scaleX ?? 1, 1, view?.scaleZ ?? 1);
      for (const entry of placements) entry.root.position.set(...mapDungeonDisplayPosition(rawAnchors.has(entry.root)?null:view, entry.position));
    };
    const offView = overhead.subscribe(() => syncView(overhead.displayedView));
    const syncAgents = () => {
      // A candidate can coexist with the old scene while its models load.
      const state = agentState.current;
      const agents = state?.loadId === loadId ? state.agents : undefined;
      const view = overhead.displayedView;
      for (const [entityId, anchor] of movingAnchors) {
        const agent = agents?.get(entityId);
        if (anchor.isEnabled(false) !== (agent?.enabled === true)) anchor.setEnabled(agent?.enabled === true);
        if (!agent?.enabled) continue;
        const { position, yaw } = resolveDungeonAgentPose(agent, layout, width, height);
        anchor.position.set(...mapDungeonDisplayPosition(rawAnchors.has(anchor)?null:view, [position[0], position[1] + layout.tileSize[1] / 2, position[2]]));
        anchor.rotation.y = definitions.get(entityId)?.display.followFacing === false ? 0 : yaw;
      }
    };
    const release = () => {
      if (!releases.delete(release)) return;
      offView();
      sessions.delete(loadId);
      try { for (const dispose of resources.reverse()) dispose(); }
      finally { group.dispose(false, true); }
    };
    releases.add(release);

    try {
      for (const definition of definitions.values()) {
        const anchor = new TransformNode(`visual-entity:${definition.entityId}`, context.scene);
        anchor.parent = group;
        if (definition.display.compensation==='grid') gridAnchors.add(anchor);
        if (definition.display.compensation==='none') rawAnchors.add(anchor);
        if (definition.entityType === 'dungeon-agent') {
          anchor.setEnabled(false);
          movingAnchors.set(definition.entityId, anchor);
        } else {
          const tile = resolveDungeonMapTileWorldLayout(layout, width, height, definition.tileX, definition.tileY);
          placements.push({ root: anchor, position: [tile.center[0], tile.center[1] + tile.size[1] / 2, tile.center[2]] });
        }
        const objects = new Map<string, LoadedVisual>();
        const visuals = await createVisualObjects(context.scene, anchor, definition.objects, { signal, shadowGenerators,shadowQualityPresets:shadowQualityPresets??{} });
        if(signal.aborted || !releases.has(release)){visuals.dispose();throw Error('实体视觉加载已取消');}
        resources.push(visuals.dispose);
        for (const object of definition.objects) {
          const node = visuals.get(object.id)!;
          const follow = object.followStackPriority ?? definition.display.followStackPriority ?? true;
          if (object.kind === 'geometry' || object.kind === 'model') identifyStackObject(node, definition.entityId, follow, visuals.declaredNodes);
          objects.set(object.id, { defaultEnabled: object.enabled !== false, setEnabled: enabled => visuals.setEnabled(object.id,enabled) });
        }
        entities.set(definition.entityId, { definition, objects });
      }
      syncView(overhead.displayedView);
      if (movingAnchors.size) {
        const observer = context.scene.onBeforeRenderObservable.add(syncAgents);
        resources.push(() => { context.scene.onBeforeRenderObservable.remove(observer); });
        resources.push(context.communication.on(dungeonAgentsLoadedEvent, ({ loadId: loadedId }) => {
          if (loadedId === loadId) syncAgents();
        }));
      }
      for (const initialize of initializers) initialize(entities);
      sessions.set(loadId, entities);
      return release;
    } catch (error) {
      release();
      throw error;
    }
  }

  const unregister = map.register(prepare);
  context.services.set(DUNGEON_ENTITY_VISUALS, {
    current: () => sessions.get(map.activeLoadId()),
    initializeWith(initialize) { initializers.add(initialize); return () => { initializers.delete(initialize); }; },
  });
  return () => {
    unregister();
    for (const release of releases) release();
    context.services.delete(DUNGEON_ENTITY_VISUALS);
  };
};
