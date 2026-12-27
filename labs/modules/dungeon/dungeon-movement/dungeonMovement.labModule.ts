import { bucketEntries } from '../../../../core/dungeon-spatial/sparseBuckets.ts';
import { controlSetting } from '@/labs/kit/settings/LabSettingsStore';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { DUNGEON_MOVEMENT_STATE_MEMORY, type DungeonMovementStateData } from './dungeonMovement.memory';
import { DUNGEON_MOVEMENT_CONTROL_SERVICE_KEY } from '@/core/dungeon-movement/dungeonMovementControl';
import type { Mesh } from '@babylonjs/core';
import { DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import { createDungeonMovementResolver } from '@/core/dungeon-movement';
import { Color3, MeshBuilder, StandardMaterial, TransformNode } from '@babylonjs/core';
import { applyDungeonViewToNode, createDungeonViewConsumer, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView.ts';
import { resolveDungeonMapTileWorldLayout } from '@/core/scene/dungeonMapSceneLayout';
import { createLabField, createLabJson, createLabStatus, createLabSwitch, type LabModule } from '@/labs/kit';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import { dungeonMovementChangedEvent } from './dungeonMovement.protocol';
import { DUNGEON_MOVEMENT_VIEW_SERVICE_KEY } from './dungeonMovement.view';

export const dungeonMovementLabModule: LabModule = {
  id: 'dungeon-movement',
  dependencies: ['dungeon-map-loader', 'dungeon-traversal'],
  setup(context) {
    const assembly = context.services.get(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY);
    const uninstall = assembly.install('movement', createDungeonMovementResolver);
    const movementMemory = context.memory.acquire(DUNGEON_MOVEMENT_STATE_MEMORY);
    const gridMemory = context.memory.acquire(DUNGEON_GRID_MEMORY);
    const control = context.services.get(DUNGEON_MOVEMENT_CONTROL_SERVICE_KEY);
    const panel = context.ui.addPanel('dungeon-movement', '地牢移动仲裁');
    const toggle = createLabSwitch('显示移动目标格临时预留', false);
    const numberInput = (value: number, min?: number, max?: number) => {
      const input = document.createElement('input');
      input.type = 'number'; input.step = 'any'; input.value = String(value);
      if (min !== undefined) input.min = String(min);
      if (max !== undefined) input.max = String(max);
      return input;
    };
    const commitProgress = numberInput(0.5, 0, 1);
    const playerBasePriority = numberInput(1000);
    const progressWeight = numberInput(1, 0);
    const apply = document.createElement('button');
    apply.type = 'button'; apply.textContent = '应用到本次运行';
    const status = createLabStatus('尚未加载地图。');
    const summary = createLabJson('尚未加载地图。');
    panel.content.append(toggle.row,
      createLabField('移动提交进度（0–1）', commitProgress),
      createLabField('玩家基础优先级', playerBasePriority),
      createLabField('移动进度优先级权重', progressWeight), apply, status, summary);

    let rememberedConfig: Partial<DungeonMovementStateData['config']> = {};
    let current: DungeonMovementStateData | null = null;
    let root: TransformNode | null = null;
    let materials: StandardMaterial[] = [];
    let view: ResolvedDungeonView | null = null;
    let offChanges: (() => void) | null = null;
    let sequence = 0;
    let lastSummaryAt = 0;
    let dirty = false;
    const pendingTiles = new Set<number>();
    const boxes = new Map<number, Mesh>();
    const viewConsumer = createDungeonViewConsumer(next => {
      view = next;
      if (root) applyDungeonViewToNode(root, view);
    });
    const disposeMarkers = () => {
      root?.dispose(false, false); root = null; boxes.clear();
      materials.forEach(material => material.dispose()); materials = [];
    };
    const syncConfig = () => {
      const config = current?.config;
      if (!config) return;
      commitProgress.value = String(config.commitProgress);
      playerBasePriority.value = String(config.playerBasePriority);
      progressWeight.value = String(config.progressWeight);
    };
    const refreshSummary = () => {
      if (!current || panel.content.hidden) return;
      summary.textContent = JSON.stringify({
        loadId: current.loadId,
        activeMoves: control.debugActiveMoves(current.loadId),
        targetReservations: [...bucketEntries(current.movementReservationsByTile)].flatMap(([index,owners]) =>
          owners.size ? [{ tileIndex: index, actors: Object.fromEntries(owners) }] : []),
        crossingPointReservations: [...bucketEntries(current.movementReservationsByPoint)].flatMap(([index,owners]) =>
          owners.size ? [{ pointIndex: index, actors: Object.fromEntries(owners) }] : []),
      }, null, 2);
      lastSummaryAt = performance.now();
    };
    const renderMarkers = (full = true) => {
      if (!toggle.input.checked || !current) { disposeMarkers(); pendingTiles.clear(); return; }
      const loaded = current;
      const map = gridMemory.current;
      if (!map || map.loadId !== loaded.loadId) { disposeMarkers(); return; }
      if (!root) {
        full = true;
        root = new TransformNode('movement_debug_' + loaded.loadId, context.scene);
        applyDungeonViewToNode(root, view);
        const material = new StandardMaterial('movement_reservation_' + loaded.loadId, context.scene);
        material.diffuseColor = Color3.FromHexString('#22d3ee'); material.alpha = 0.3; material.wireframe = true;
        materials.push(material);
      }
      if (full) {
        for (const index of boxes.keys()) pendingTiles.add(index);
        for (const [index] of bucketEntries(loaded.movementReservationsByTile)) pendingTiles.add(index);
      }
      pendingTiles.forEach(index => {
        if (!loaded.movementReservationsByTile[index]?.size) {
          boxes.get(index)?.dispose(); boxes.delete(index); return;
        }
        if (boxes.has(index)) return;
        const layout = resolveDungeonMapTileWorldLayout(map,
          map.width, map.height, index % map.width, Math.floor(index / map.width));
        const box = MeshBuilder.CreateBox('movement_target_' + loaded.loadId + '_' + index, {
          width: layout.size[0] * 0.58, height: Math.max(0.1, layout.size[1] * 0.12), depth: layout.size[2] * 0.58,
        }, context.scene);
        box.position.set(layout.center[0], layout.center[1] + layout.size[1] * 0.76, layout.center[2]);
        box.material = materials[0]!; box.parent = root; box.isPickable = false; boxes.set(index, box);
      });
      pendingTiles.clear();
    };
    const applyConfig = () => {
      if (!current) { status.textContent = '请先加载地图。'; return; }
      try {
        const applied = control.updateConfig(current.loadId, {
          commitProgress: commitProgress.value.trim() ? Number(commitProgress.value) : NaN,
          playerBasePriority: playerBasePriority.value.trim() ? Number(playerBasePriority.value) : NaN,
          progressWeight: progressWeight.value.trim() ? Number(progressWeight.value) : NaN,
        });
        status.textContent = applied ? '已应用到本次运行的共享移动仲裁器。' : '地图已切换，请重新应用配置。';
      } catch (error) { status.textContent = error instanceof Error ? error.message : String(error); }
    };
    const applyRememberedConfig = () => {
      if (!current || !Object.keys(rememberedConfig).length) return;
      control.updateConfig(current.loadId, rememberedConfig);
      rememberedConfig = {};
    };
    const onToggle = () => renderMarkers();
    apply.addEventListener('click', applyConfig);
    toggle.input.addEventListener('change', onToggle);
    context.services.set(DUNGEON_MOVEMENT_VIEW_SERVICE_KEY, { acquire: viewConsumer.acquire });
    const offMap = context.communication.on(dungeonMapChangedEvent, event => {
      const loaded = movementMemory.current;
      if (!loaded || loaded.loadId !== event.loadId) return;
      offChanges?.(); disposeMarkers(); pendingTiles.clear(); current = loaded; sequence = 0;
      dirty = false; lastSummaryAt = 0;
      offChanges = control.subscribe(loaded.loadId, change => {
        movementMemory.markChanged();
        sequence += 1;
        if (change.kind === 'config-changed') syncConfig();
        dirty = true;
        if (change.fromTileIndex !== undefined) pendingTiles.add(change.fromTileIndex);
        if (change.toTileIndex !== undefined) pendingTiles.add(change.toTileIndex);
        void context.communication.publish(dungeonMovementChangedEvent,
          { loadId: loaded.loadId, sequence, change },
          change.requestId ? { correlationId: change.requestId } : undefined);
      });
      applyRememberedConfig(); syncConfig(); refreshSummary(); renderMarkers();
      status.textContent = `正在查看地图加载 #${event.loadId} 的移动仲裁。`;
    });
    const stopFrameTask = context.scheduler.register({
      id: 'update', phase: 'debug', order: 200, description: '可见移动摘要采样',
      run: () => {
        if (!current) return;
        if (dirty) { dirty = false; renderMarkers(false); refreshSummary(); return; }
        if (!panel.content.hidden && current.activeRequests.size > 0
          && performance.now() - lastSummaryAt >= 250) refreshSummary();
      },
    });
    const visibilityObserver = new MutationObserver(() => {
      if (!panel.content.hidden) refreshSummary();
    });
    visibilityObserver.observe(panel.content, { attributes: true, attributeFilter: ['hidden'] });
    const rememberedSettings = context.ui.registerSettings('dungeon-movement', [
      controlSetting('debug', '显示移动目标格临时预留', toggle.input, { defaultRemember: true, legacyKey: 'dungeon-movement/debug' }),
      ...([
        ['commitProgress', '移动提交进度', commitProgress],
        ['playerBasePriority', '玩家基础优先级', playerBasePriority],
        ['progressWeight', '移动进度优先级权重', progressWeight],
      ] as const).map(([key, label, input]) => controlSetting(key, label, input, {
        write: value => { rememberedConfig = { ...rememberedConfig, [key]: Number(value) }; input.value = String(value); },
      })),
    ], () => { applyRememberedConfig(); onToggle(); });
    return () => {
      rememberedSettings.dispose();
      apply.removeEventListener('click', applyConfig); toggle.input.removeEventListener('change', onToggle);
      uninstall();
      offMap(); offChanges?.(); stopFrameTask();
      visibilityObserver.disconnect(); viewConsumer.dispose();
      context.services.delete(DUNGEON_MOVEMENT_VIEW_SERVICE_KEY); disposeMarkers(); panel.root.remove();
    };
  },
};
