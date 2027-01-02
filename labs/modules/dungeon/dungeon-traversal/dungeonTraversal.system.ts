import { debugCells } from '../../../../core/dungeon-spatial/spatialCells.ts';
import { createDungeonTraversalPanel } from './dungeonTraversal.panel';
import { bucketEntries } from '../../../../core/dungeon-spatial/sparseBuckets.ts';
import { controlSetting } from '@/labs/kit/settings/LabSettingsStore';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { DUNGEON_TRAVERSAL_STATE_MEMORY, type DungeonTraversalStateData } from './dungeonTraversal.memory';
import { DUNGEON_TRAVERSAL_CONTROL_SERVICE_KEY } from '@/core/dungeon-traversal/dungeonTraversalControl';
import type { Mesh } from '@babylonjs/core';
import { DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import { createDungeonTraversalWorld } from '@/core/dungeon-traversal';
import { Color3, MeshBuilder, StandardMaterial, TransformNode } from '@babylonjs/core';
import { applyDungeonViewToNode, createDungeonViewConsumer, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView.ts';
import { type DungeonMovementDirection } from '@/core/dungeon-movement';
import { allCorners, type OpenCorners } from '@/core/dungeon-space';
import { cornerDebugMesh } from './cornerDebugMesh';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';
import { type LabModule } from '@/labs/kit';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import { dungeonTraversalChangedEvent } from './dungeonTraversal.protocol';
import { DUNGEON_TRAVERSAL_VIEW_SERVICE_KEY } from './dungeonTraversal.view';

export const setupDungeonTraversalSystem: LabModule['setup'] = context => {
  const assembly = context.services.get(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY);
  const uninstall = assembly.install('traversal', createDungeonTraversalWorld);
  const traversalMemory = context.memory.acquire(DUNGEON_TRAVERSAL_STATE_MEMORY);
  const gridMemory = context.memory.acquire(DUNGEON_GRID_MEMORY);
  const control = context.services.get(DUNGEON_TRAVERSAL_CONTROL_SERVICE_KEY);
  const {
    panel, summary, toggle, actorSelect, result,
    directionSelect, inspect
  } = createDungeonTraversalPanel(context);

  let current: DungeonTraversalStateData | null = null;
  let root: TransformNode | null = null;
  let materials: StandardMaterial[] = [];
  let view: ResolvedDungeonView | null = null;
  let offChanges: (() => void) | null = null;
  let sequence = 0;
  let dirty = false;
  let actorsDirty = false;
  const pendingActors = new Set<string>();
  const pendingTiles = new Set<number>();
  const boxes = new Map<string, Mesh>();
  const actorKeys = new Map<string,string[]>();
  const viewConsumer = createDungeonViewConsumer(next => {
    view = next;
    if (root) applyDungeonViewToNode(root, view);
  });
  const disposeMarkers = () => {
    root?.dispose(false, false); root = null; boxes.clear(); actorKeys.clear();
    materials.forEach(material => material.dispose()); materials = [];
  };
  const loadedCells = (id:string) => (current?.actors.get(id) as import('../../../../core/dungeon-spatial/dungeonSpatialState.ts').SpatialBody | undefined)?.coverage;
  const refreshSummary = () => {
    if (!current || panel.content.hidden) return;
    const traversal = current;
    summary.textContent = JSON.stringify({
      loadId: current.loadId,
      actors: [...traversal.actors.values()].map(actor => ({ id: actor.id, kind: actor.kind,
        tileIndex: actor.tileIndex, enabled: actor.enabled, blocksMovement: actor.blocksMovement,
        occupied: [...(loadedCells(actor.id)?.keys() ?? [])], openCorners: actor.openCorners })),
      occupiedTiles: [...bucketEntries(traversal.occupantIdsByTile)].flatMap(([index,ids]) => ids.size
        ? [{ tileIndex: index, actorIds: [...ids] }] : []),
      pathReservations: [...bucketEntries(traversal.pathReservationsByTile)].flatMap(([index,ids]) => ids.size
        ? [{ tileIndex: index, actors: Object.fromEntries(ids) }] : []),
    }, null, 2);
  };
  const renderMarkers = (full = true) => {
    if (!toggle.input.checked || !current) { disposeMarkers(); pendingActors.clear(); pendingTiles.clear(); return; }
    const loaded = current;
    const map = gridMemory.current;
    if (!map || map.loadId !== loaded.loadId) { disposeMarkers(); return; }
    if (!root) {
      full = true;
      root = new TransformNode('traversal_debug_' + loaded.loadId, context.scene);
      applyDungeonViewToNode(root, view);
      for (const [name, color] of [['occupied', '#f59e0b'], ['route', '#facc15']]) {
        const material = new StandardMaterial('traversal_' + name + '_' + loaded.loadId, context.scene);
        material.diffuseColor = Color3.FromHexString(color!);
        material.alpha = 0.24;
        material.wireframe = name === 'route';
        materials.push(material);
      }
    }
    if (full) {
      loaded.actors.forEach(actor => pendingActors.add(actor.id));
      actorKeys.forEach((_, id) => pendingActors.add(id));
      for (const key of boxes.keys()) if (key.startsWith('tile:')) pendingTiles.add(Number(key.slice(5)));
      for (const [index] of bucketEntries(loaded.pathReservationsByTile)) pendingTiles.add(index);
    }
    const update = (key: string, tileIndex: number | undefined, scale: number, materialIndex: number, corners?: OpenCorners) => {
      if (tileIndex === undefined || tileIndex < 0) { boxes.get(key)?.dispose(); boxes.delete(key); return; }
      const layout = resolveDungeonMapTileWorldLayout(map, map.width, map.height,
        tileIndex % map.width, Math.floor(tileIndex / map.width));
      let box = boxes.get(key);
      const signature = corners && JSON.stringify(corners);
      if (!box || box.metadata !== signature) {
        box?.dispose();
        const name = 'traversal_' + loaded.loadId + '_' + key;
        box = corners ? cornerDebugMesh(name, corners, context.scene)
          : MeshBuilder.CreateBox(name, {size: 1}, context.scene);
        box.metadata = signature;
        if (corners) {
          box.enableEdgesRendering();
          box.edgesColor.set(1, .65, .1, 1);
          box.edgesWidth = 3;
        }
        box.material = materials[materialIndex]!;
        box.parent = root;
        box.isPickable = false;
        boxes.set(key, box);
      }
      box.scaling.set(layout.size[0] * scale, materialIndex === 0 ? Math.max(0.18, layout.size[1] * 0.18) : 0.12, layout.size[2] * scale);
      box.position.set(layout.center[0], layout.center[1] + layout.size[1] * (materialIndex === 0 ? 0.56 : 0.68), layout.center[2]);
    };
    pendingActors.forEach(id => {
      const actor = loaded.actors.get(id);
      const cells = loadedCells(id);
      const entries = !actor?.enabled || !actor.blocksMovement ? [] : cells ? debugCells(map,cells)
        : [{tile:actor.tileIndex,openCorners:actor.openCorners ?? allCorners(true)}];
      const keys = entries.map(({tile,openCorners},i) => {
        const key = 'actor:' + id + ':' + i;
        update(key,tile,1,0,openCorners);
        return key;
      });
      for (const key of actorKeys.get(id)?.slice(keys.length) ?? []) update(key,undefined,1,0);
      if (keys.length) actorKeys.set(id,keys); else actorKeys.delete(id);
    });
    pendingTiles.forEach(index => update('tile:' + index,
      loaded.pathReservationsByTile[index]?.size ? index : undefined, 0.34, 1));
    pendingActors.clear(); pendingTiles.clear();
  };
  const refreshActorSelect = () => {
    const selected = actorSelect.value;
    const actors = current?.actors;
    actorSelect.replaceChildren(...[...(actors?.values() ?? [])].map(actor =>
      new Option(`${actor.kind} · ${actor.id}`, actor.id)));
    if (actors?.has(selected)) actorSelect.value = selected;
  };
  const inspectNext = () => {
    const traversal = current;
    const actor = traversal?.actors.get(actorSelect.value);
    if (!traversal || !actor) { result.textContent = '请先选择有效 Actor。'; return; }
    const inspection = control.inspectStep(traversal.loadId, actor.id, actor.tileIndex,
      directionSelect.value as DungeonMovementDirection);
    if (!inspection) { result.textContent = '地图已切换，请重新选择 Actor。'; return; }
    result.textContent = inspection.blockedReason
      ? `不可通行：${inspection.blockedReason}；阻挡对象 ${inspection.blockingEntityIds.join('、') || '无'}。`
      : `可通行：目标格 index ${inspection.toTileIndex}。`;
  };
  const onToggle = () => renderMarkers();
  inspect.addEventListener('click', inspectNext);
  toggle.input.addEventListener('change', onToggle);
  context.services.set(DUNGEON_TRAVERSAL_VIEW_SERVICE_KEY, { acquire: viewConsumer.acquire });
  const offMap = context.communication.on(dungeonMapChangedEvent, event => {
    const loaded = traversalMemory.current;
    if (!loaded || loaded.loadId !== event.loadId) return;
    offChanges?.(); disposeMarkers(); pendingActors.clear(); pendingTiles.clear(); current = loaded; sequence = 0;
    dirty = false; actorsDirty = false;
    result.textContent = '选择 Actor 和方向，查看通行结果。';
    offChanges = control.subscribe(loaded.loadId, change => {
      traversalMemory.markChanged();
      sequence += 1;
      dirty = true;
      if (change.actorId) pendingActors.add(change.actorId);
      change.tileIndices?.forEach(index => pendingTiles.add(index));
      if (change.kind === 'actor-registered' || change.kind === 'actor-unregistered') actorsDirty = true;
      void context.communication.publish(dungeonTraversalChangedEvent,
        { loadId: loaded.loadId, sequence, change },
        change.requestId ? { correlationId: change.requestId } : undefined);
    });
    refreshActorSelect(); refreshSummary(); renderMarkers();
  });
  const stopDebugTask = context.scheduler.register({
    id: 'debug-refresh', phase: 'debug', order: 100, description: '合并通行增量，更新受影响的标记',
    enabled: () => dirty,
    run: () => {
      dirty = false;
      if (actorsDirty && !panel.content.hidden) { refreshActorSelect(); actorsDirty = false; }
      refreshSummary(); renderMarkers(false);
    },
  });
  const visibilityObserver = new MutationObserver(() => {
    if (!panel.content.hidden) { refreshSummary(); if (actorsDirty) { refreshActorSelect(); actorsDirty = false; } }
  });
  visibilityObserver.observe(panel.content, { attributes: true, attributeFilter: ['hidden'] });
  const rememberedSettings = context.ui.registerSettings('dungeon-traversal', [
    controlSetting('debug', '显示实占位与寻路预约', toggle.input, { defaultRemember: true, legacyKey: 'dungeon-traversal/debug' }),
    controlSetting('direction', '方向', directionSelect),
  ], () => { onToggle(); });
  return () => {
    rememberedSettings.dispose();
    inspect.removeEventListener('click', inspectNext); toggle.input.removeEventListener('change', onToggle);
    stopDebugTask(); uninstall();
    offMap(); offChanges?.(); visibilityObserver.disconnect(); viewConsumer.dispose();
    context.services.delete(DUNGEON_TRAVERSAL_VIEW_SERVICE_KEY); disposeMarkers(); panel.root.remove();
  };
};
