import { regularGrid } from '../../../../core/map-document/dungeonMapDocument.regular.ts';
import { DUNGEON_INTERACTION_CONTROL, createDungeonInteractionControl } from '@/core/dungeon-interaction/dungeonInteractionControl';
import { Color4 } from '@babylonjs/core';
import {
  applyDungeonEntranceToRuntime,
  findDungeonDocumentEntrance,
  validateDungeonTransitionDocument,
} from '@/core/dungeon-transition';
import { resolveDungeonDocumentPlayerSpawn } from '@/core/dungeon-player-spawn';
import { resolveDungeonPlayerArrival } from '@/core/dungeon-player-spawn/dungeonPlayerArrival';
import { DungeonRuntimeAssembly, DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY } from '@/core/dungeon-runtime/dungeonRuntimeAssembly';
import {
  applyDungeonRuntimeSaveState,
  createDungeonRuntimeSaveState,
  type DungeonRuntimeSaveState,
} from '@/core/dungeon-runtime-save';
import type { DungeonPlayerSpawnBinding } from '@/core/dungeon-player-spawn';
import type { DungeonRuntime } from '@/core/dungeon-runtime';
import {
  isDungeonMapDefinitionRefsDelta,
  loadDungeonMapDocumentV2,
} from '@/core/map';
import { loadConfig } from '@/core/config';
import { loadSceneEnvironmentDeclarations } from '@/core/scene/sceneEnvironment.loader';
import {
  isDungeonMapDocumentDeltaV1,
  type DungeonMapDocumentV2,
} from '@/core/map-document';
import {
  createDungeonDocumentSceneEnvironmentAsync,
  parseSceneEnvironmentPresetLibrary,
  parseShadowQualityPresetLibrary,
  resolveDungeonDocumentSceneEnvironment,
  resolveDungeonMapTileWorldLayout,
  warmupSceneRendering,
  type DungeonMapSceneEnvironmentInstance,
} from '@/core/scene';
import { createSceneEnvironmentViewController } from '@/core/dungeon-view/sceneEnvironmentDisplay.ts';
import { DungeonSceneDraft, createDungeonSceneEditing, validateSceneTransformOverrides, type SceneTransformOverrides } from './dungeonSceneEditing';
import type { SceneEnvironmentPreset } from '@/core/scene/sceneEnvironment.types';
import {
  createLabField,
  createLabJson,
  createLabStatus,
  type LabModule,
  type LabCheckpointLoad,
  type LabStateJsonValue,
  type LabStateRegistration,
} from '@/labs/kit';
import { DUNGEON_LIBRARIES_MEMORY } from '../dungeon-libraries/dungeonLibraries.memory';
import { DUNGEON_RUNTIME_SAVES_MEMORY } from './dungeonRuntimeSaves.memory';
import { createDungeonEntityDataView, DUNGEON_ENTITY_DATA_MEMORY } from './dungeonEntityData.memory';
import { registerLabMemoryView } from '@/labs/kit/shared-memory/registerLabMemoryView';
import {
  dungeonMapChangedEvent,
  dungeonMapDeltaCommitRequest,
  dungeonMapDeltasRequest,
  dungeonRuntimeChangedEvent,
  dungeonRuntimeCommitRequest,
  type DungeonRuntimeCommitRequest,
  dungeonRuntimeSaveStatesRequest,
  dungeonMapSwitchRequest,
} from './dungeonMapLoader.protocol';
import { DUNGEON_SESSION_INFO_MEMORY, createDungeonSessionInfoController } from './dungeonSession.memory';
import { DUNGEON_PLAYER_SPAWN_MEMORY, createDungeonPlayerSpawnData } from '../player-spawn/playerSpawn.memory';
import { DUNGEON_GRID_MEMORY, createDungeonGridData } from '../dungeon-grid/dungeonGrid.memory';
import { DUNGEON_TRAVERSAL_STATE_MEMORY, allocateDungeonTraversalStateData, type DungeonTraversalOwnedData } from '../dungeon-traversal/dungeonTraversal.memory';
import { DUNGEON_MOVEMENT_STATE_MEMORY, allocateDungeonMovementStateData, type DungeonMovementOwnedData } from '../dungeon-movement/dungeonMovement.memory';
import { DUNGEON_MOVEMENT_CONTROL_SERVICE_KEY, createDungeonMovementControl } from '@/core/dungeon-movement/dungeonMovementControl';
import { DUNGEON_PLAYER_CONTROL_SERVICE_KEY, createDungeonPlayerControl } from '@/core/dungeon-player-movement/dungeonPlayerControl';
import { DUNGEON_DEFORMATION_SETTINGS_MEMORY, createDungeonDeformationData } from '../dungeon-visual-deformation/dungeonDeformation.memory';
import { DUNGEON_OVERHEAD_SETTINGS_MEMORY, createDungeonOverheadSettingsData } from '../dungeon-overhead-view/dungeonOverhead.memory';
import { DUNGEON_TRANSITION_DATA_MEMORY, createDungeonTransitionData } from '../dungeon-transition/dungeonTransition.memory';
import { DUNGEON_TRANSITION_CONTROL_SERVICE_KEY, createDungeonTransitionControl } from '@/core/dungeon-transition/dungeonTransitionControl';
import { executeDungeonActorAction } from '@/core/dungeon-runtime/dungeonActorCommands';
import { dungeonActorActionFromService, dungeonActorActionOptions, type DungeonActorAction } from '@/core/dungeon-interaction/dungeonActorAction';
import { createServiceToken } from '@/core/system-runtime/ServiceToken';
import type { DungeonPlayerSystem } from '@/core/dungeon-player-movement/dungeonPlayerSystem';
import { DUNGEON_AGENT_CONTROL_SERVICE_KEY, createDungeonAgentControl } from '@/core/dungeon-agent/dungeonAgentControl';
import type { DungeonAgentSystem } from '@/core/dungeon-agent/dungeonAgentSystem';
import { DUNGEON_TRAVERSAL_CONTROL_SERVICE_KEY, createDungeonTraversalControl } from '@/core/dungeon-traversal/dungeonTraversalControl';
import { DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID } from '@/core/dungeon-traversal';
import { DUNGEON_OBSTACLES_MEMORY, createDungeonObstaclesData } from '../dungeon-obstacle/dungeonObstacles.memory';
import { DUNGEON_OBSTACLE_CONTROL_SERVICE_KEY, type DungeonObstacleControl } from '@/core/dungeon-obstacle/dungeonObstacleControl';
import { setDungeonObstacleActive } from '@/core/dungeon-obstacle';
import { DUNGEON_PLAYER_STATE_MEMORY, DUNGEON_OBSTACLE_STATE_MEMORY, allocateDungeonPlayerStateData, allocateDungeonObstacleStateData, type DungeonPlayerStateData, type DungeonObstacleStateData } from '../dungeon-runtime/dungeonRuntime.memory';
import { DUNGEON_SCENE_ENVIRONMENT_VIEW_SERVICE_KEY } from './dungeonMapLoader.view';
import { DUNGEON_MAP_VISUAL_PREPARATION, type PrepareDungeonMapVisuals } from './dungeonMapVisualPreparation';
import {
  createDungeonMapDeltaStore,
  type DungeonMapDeltaStore,
  type DungeonMapSavedDelta,
} from './dungeonMapLoader.deltaStore';

type SavedDungeonMapDeltas = Readonly<Record<string, DungeonMapSavedDelta>> & LabStateJsonValue;
type SavedDungeonRuntimeStates = Readonly<Record<string, DungeonRuntimeSaveState>> & LabStateJsonValue;

const isRecord = (value: unknown): value is Record<string, unknown> => (
  value !== null && typeof value === 'object' && !Array.isArray(value)
);

const validateSavedDungeonMapDeltas = (value: unknown): SavedDungeonMapDeltas => {
  if (!isRecord(value)) throw new Error('地图 Delta 存档必须是对象。');
  Object.entries(value).forEach(([presetKey, delta]) => {
    if ((!isDungeonMapDocumentDeltaV1(delta) && !isDungeonMapDefinitionRefsDelta(delta))
      || delta.basePresetKey !== presetKey) {
      throw new Error(`地图“${presetKey}”的 Delta 存档无效。`);
    }
  });
  return structuredClone(value) as SavedDungeonMapDeltas;
};

const validateDungeonRuntimeSaveState = (value: unknown, presetKey: string): value is DungeonRuntimeSaveState => {
  if (!isRecord(value) || (value.version !== 1 && value.version !== 2) || value.dungeonPresetKey !== presetKey) return false;
  if (value.bodies !== undefined && (!Array.isArray(value.bodies) || !value.bodies.every(row => isRecord(row)
    && typeof row.bodyId === 'string' && typeof row.entityId === 'string' && Number.isInteger(row.tileX)
    && Number.isInteger(row.tileY) && typeof row.facing === 'string' && typeof row.enabled === 'boolean'))) return false;
  const position = value.playerPosition;
  if (position !== undefined && (!isRecord(position)
    || !Number.isInteger(position.tileX) || !Number.isInteger(position.tileY))) return false;
  if (value.playerFacing !== undefined
    && !['north', 'east', 'south', 'west'].includes(value.playerFacing as string)) return false;
  return value.obstacleStates === undefined || (isRecord(value.obstacleStates)
    && Object.values(value.obstacleStates).every((active) => typeof active === 'boolean'));
};

const validateSavedDungeonRuntimeStates = (value: unknown): SavedDungeonRuntimeStates => {
  if (!isRecord(value)) throw new Error('地牢 Runtime 存档必须是对象。');
  Object.entries(value).forEach(([presetKey, state]) => {
    if (!validateDungeonRuntimeSaveState(state, presetKey)) {
      throw new Error(`地图“${presetKey}”的 Runtime 存档无效。`);
    }
  });
  return structuredClone(value) as SavedDungeonRuntimeStates;
};

export const dungeonMapLoaderLabModule: LabModule = {
  id: 'dungeon-map-loader',
  events: [{ definition: dungeonMapChangedEvent, publishes: true }],
  dependencies: ['dungeon-libraries'],
  setup(context) {
    const librariesReference = context.memory.acquire(DUNGEON_LIBRARIES_MEMORY);
    const assembly = new DungeonRuntimeAssembly();
    context.services.set(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY, assembly);
    const visualPreparers = new Set<PrepareDungeonMapVisuals>();
    context.services.set(DUNGEON_MAP_VISUAL_PREPARATION, {
      register(prepare) { visualPreparers.add(prepare); return () => { visualPreparers.delete(prepare); }; },
      activeLoadId: () => activeLoadId,
    });
    const deformationMemory = context.memory.acquire(DUNGEON_DEFORMATION_SETTINGS_MEMORY);
    const overheadMemory = context.memory.acquire(DUNGEON_OVERHEAD_SETTINGS_MEMORY);
    const transitionMemory = context.memory.acquire(DUNGEON_TRANSITION_DATA_MEMORY);
    const sessionMemory = context.memory.acquire(DUNGEON_SESSION_INFO_MEMORY);
    const sessionInfo = createDungeonSessionInfoController(sessionMemory);
    const playerSpawn = context.memory.acquire(DUNGEON_PLAYER_SPAWN_MEMORY);
    const gridMemory = context.memory.acquire(DUNGEON_GRID_MEMORY);
    const traversalMemory = context.memory.acquire(DUNGEON_TRAVERSAL_STATE_MEMORY);
    const movementMemory = context.memory.acquire(DUNGEON_MOVEMENT_STATE_MEMORY);
    const obstaclesMemory = context.memory.acquire(DUNGEON_OBSTACLES_MEMORY);
    const playerState = context.memory.acquire(DUNGEON_PLAYER_STATE_MEMORY);
    const obstacleState = context.memory.acquire(DUNGEON_OBSTACLE_STATE_MEMORY);
    const panel = context.ui.addPanel('dungeon-map-loader', '当前地图');
    const sessionStatus = createLabJson('');
    const refreshSessionStatus = () => { sessionStatus.textContent = JSON.stringify(assembly.inspect(), null, 2); };
    const offSessionStatus = assembly.subscribe(refreshSessionStatus);
    refreshSessionStatus();
    panel.content.append(createLabField('Session 准备顺序与状态', sessionStatus));
    const mapKey = document.createElement('input');
    mapKey.readOnly = true;
    const sceneKey = document.createElement('input');
    sceneKey.readOnly = true;
    const json = createLabJson('尚未加载地图。');
    const deltaRefreshButton = document.createElement('button');
    deltaRefreshButton.type = 'button';
    deltaRefreshButton.textContent = '结算并刷新当前地图 Delta';
    const deltaJson = createLabJson('尚无地图 Delta。');
    const status = createLabStatus('等待地图装载……');
    const reloadMapButton = document.createElement('button');
    reloadMapButton.type = 'button';
    reloadMapButton.textContent = '重新加载当前地图';
    reloadMapButton.title = '重新读取地图与场景预设，保留当前 Lab 页面';
    reloadMapButton.dataset.labReloadMap = '';
    reloadMapButton.disabled = true;
    const removeReloadMapButton = context.ui.addHeaderAction(reloadMapButton);
    const actionStatus = createLabStatus('');
    const actionDetails = createLabJson(''); actionDetails.hidden = true;
    const reloadActions = document.createElement('button');
    reloadActions.type = 'button'; reloadActions.textContent = '重新加载当前地图'; reloadActions.hidden = true;
    let actionPause: (() => void) | null = null;
    panel.content.append(
      createLabField('地图预设', mapKey),
      createLabField('场景预设', sceneKey),
      json,
      createLabField('地图结构差分', deltaRefreshButton),
      deltaJson,
      status,
      actionStatus, reloadActions, actionDetails,
    );

    const stopSimulation = context.scheduler.register({ id: 'spatial-actions', phase: 'simulation', order: 100,
      description: '统一空间动作推进与有序规则边界',
      enabled: () => !assembly.isPaused,
      run: delta => {
        if (!activeRuntime || activeRuntime.installedSystems?.movement === false) return;
        const runtime = activeRuntime;
        const result=runtime.movementResolver.tick(delta, slice => assembly.projectSimulation(slice),
          () => activeRuntime === runtime && !assembly.isPaused);
        if(activeRuntime!==runtime)return;
        if(result.stall) {
          actionPause??=assembly.acquirePause();
          actionStatus.textContent=result.stall.message;
          actionDetails.hidden=false;actionDetails.textContent=JSON.stringify(result.stall,null,2);
          reloadActions.hidden=false;
        } else if(result.yielded) {
          actionStatus.textContent=`动作处理已分帧，待处理 ${result.remainingSeconds.toFixed(3)} 秒；模拟仍在继续。`;
        } else if(!actionPause)actionStatus.textContent='';
        if(result.yielded||result.stall)movementMemory.markChanged();
      },
    });
    let generation = 0;
    let pendingLoad: AbortController | null = null;
    let failedWarmupLayer: ReturnType<typeof context.viewport.openHtmlLayer> | null = null;
    let failedWarmupPause: (() => void) | null = null;
    let activeLoadId = 0;
    let runtimeRevision = 0;
    let activePresetKey: string | null = null;
    let activeRuntime: DungeonRuntime | null = null;
    let activeSpawn: DungeonPlayerSpawnBinding | null = null;
    let activeBaseDocument: DungeonMapDocumentV2 | null = null;
    let activeLiveDocument: DungeonMapDocumentV2 | null = null;
    let restoringLabState = false;
    let checkpointSwitching = false;
    const runtimeSaves = context.memory.acquire(DUNGEON_RUNTIME_SAVES_MEMORY);
    const entityDataMemory = context.memory.acquire(DUNGEON_ENTITY_DATA_MEMORY);
    const dungeonMapDeltaStore = createDungeonMapDeltaStore();
    let deltaStateRegistration: LabStateRegistration<DungeonMapDeltaStore> | null = null;
    let runtimeStatesRegistration: LabStateRegistration<typeof runtimeSaves> | null = null;
    let activeInstance: DungeonMapSceneEnvironmentInstance | null = null;
    let sceneEditing: ReturnType<typeof createDungeonSceneEditing> | null = null;
    let sceneEditingBusy = false;
    let activeSceneBase: SceneEnvironmentPreset | null = null;
    const sceneDrafts = new Map<string, DungeonSceneDraft>();
    let restoredSceneDrafts: Record<string, SceneTransformOverrides> = {};
    const sceneDraftChanged = () => { sceneDraftState.markChanged(); objectRegistration?.refresh(); };
    const getSceneDraft = (base: SceneEnvironmentPreset) => {
      let draft = sceneDrafts.get(base.presetKey);
      if (!draft) draft = new DungeonSceneDraft(base, sceneDraftChanged, restoredSceneDrafts[base.presetKey]);
      else if (JSON.stringify(draft.base) !== JSON.stringify(base)) draft = draft.reload(base);
      sceneDrafts.set(base.presetKey, draft);
      return draft;
    };
    const objectRegistration = context.objects?.register({
      id: 'map-scene', label: '地图场景', roots: () => activeInstance ? [activeInstance.root] : [],
      retainSceneSelectionForMissingObjects: true,
      objects: () => sceneEditing?.objects() ?? [],
    });
    const sceneDraftState = context.labState.registerReference({ moduleId: 'dungeon-map-loader', key: 'scene-transforms', version: 1,
      value: sceneDrafts, inspect: () => Object.fromEntries([...sceneDrafts].map(([key, draft]) => [key, { dirty: draft.dirty, edits: Object.keys(draft.history.value).length }])),
      save: {
        serialize: () => ({ ...restoredSceneDrafts, ...Object.fromEntries([...sceneDrafts].map(([key, draft]) => [key, draft.history.value])) }) as unknown as LabStateJsonValue,
        validate(saved, version) {
          if (version !== 1 || !saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('场景变换存档无效。');
          const values = Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, validateSceneTransformOverrides(value)]));
          const environments = librariesReference.current?.environments;
          if (environments) for (const [key, value] of Object.entries(values)) {
            if (!environments[key]) throw new Error(`场景变换存档引用了不存在的预设：${key}`);
            new DungeonSceneDraft(environments[key], () => {}, value);
          }
          return values as unknown as LabStateJsonValue;
        },
        restore(_value, saved) {
          sceneEditingBusy = true; objectRegistration?.refresh();
          try {
            sceneEditing?.dispose(); sceneEditing = null; sceneDrafts.clear();
            restoredSceneDrafts = structuredClone(saved) as unknown as Record<string, SceneTransformOverrides>;
            if (activeInstance && activeSceneBase) sceneEditing = bindSceneEditing(activeInstance, getSceneDraft(activeSceneBase));
          } finally { sceneEditingBusy = false; sceneEditing?.sync(); objectRegistration?.refresh(); }
        },
      },
    });
    let agentCommandSession: { loadId: number; map: DungeonRuntime['map']; system: DungeonAgentSystem } | null = null;
    const agentControl = createDungeonAgentControl(() => {
      if (!activeRuntime) return null;
      if (agentCommandSession?.map === activeRuntime.map && agentCommandSession.loadId === activeLoadId) return agentCommandSession;
      const system = assembly.readPreparation<DungeonAgentSystem>(activeRuntime, 'dungeon-agent');
      agentCommandSession = { loadId: activeLoadId, map: activeRuntime.map, system };
      return agentCommandSession;
    });
    context.services.set(DUNGEON_AGENT_CONTROL_SERVICE_KEY, agentControl);
    const interactionAgentSystem = (): DungeonAgentSystem | undefined => {
      if (!activeRuntime) return undefined;
      // Agent is optional in composed labs, and candidate sessions are not ready yet.
      try { return assembly.readPreparation<DungeonAgentSystem>(activeRuntime, 'dungeon-agent'); }
      catch { return undefined; }
    };
    context.services.set(DUNGEON_INTERACTION_CONTROL, createDungeonInteractionControl(() => activeRuntime ? {
      loadId: activeLoadId, map: activeRuntime.map, world: activeRuntime.traversal,
      moving: entityId => {
        const system = interactionAgentSystem();
        const index = system?.state.agentIndexByEntityId.get(entityId);
        return !!activeRuntime?.movementResolver.getActiveRequest(entityId) || index !== undefined && !!system?.state.agents[index]?.movement;
      },
      facing: entityId => {
        const system = interactionAgentSystem();
        const index = system?.state.agentIndexByEntityId.get(entityId);
        return index === undefined ? undefined : system?.state.agents[index]?.facing;
      },
    } : null));
    context.services.set(DUNGEON_TRANSITION_CONTROL_SERVICE_KEY, createDungeonTransitionControl(() =>
      activeRuntime ? { loadId: activeLoadId, map: activeRuntime.map } : null));
    let playerCommandSession: { loadId: number; runtime: DungeonRuntime; system: DungeonPlayerSystem } | null = null;
    const playerControl = createDungeonPlayerControl(() => {
      if (!activeRuntime) return null;
      if (playerCommandSession?.runtime === activeRuntime) return playerCommandSession;
      const system = assembly.readPreparation<DungeonPlayerSystem>(activeRuntime, 'player-movement');
      playerCommandSession = { loadId: activeLoadId, runtime: activeRuntime, system };
      return playerCommandSession;
    });
    context.services.set(DUNGEON_PLAYER_CONTROL_SERVICE_KEY, playerControl);
    let actorActionSession = new AbortController();
    const resetActorActionSession = () => {
      actorActionSession.abort(new Error('角色命令所属地图已切换或卸载。'));
      actorActionSession = new AbortController();
    };
    const actorControl = {
      execute(loadId: number, action: DungeonActorAction) {
        const runtime = activeRuntime;
        if (!runtime || loadId !== activeLoadId || assembly.isPaused || context.scheduler.isPaused) {
          throw new Error('角色命令所属地图会话不可用。');
        }
        if (runtime.installedSystems?.movement === false || runtime.installedSystems?.traversal === false) {
          throw new Error('当前 Lab 未装配角色移动所需的系统。');
        }
        return executeDungeonActorAction(action, {
          runtime, signal: actorActionSession.signal,
          player: () => playerControl.acquire(loadId),
          agent: () => interactionAgentSystem() ? agentControl.acquire(loadId) : null,
          onTeleport: () => { void commitRuntime('actor-position-teleported').catch(error => console.error('发布角色位置失败。', error)); },
        });
      },
    };
    const actorControlToken = createServiceToken<typeof actorControl>('dungeon:actor-control');
    context.services.set(actorControlToken, actorControl, Object.fromEntries(dungeonActorActionOptions.map(({ commandId }) =>
      [commandId, (parameters: Readonly<Record<string, unknown>>, { sessionId }: { sessionId?: number }) => actorControl.execute(sessionId ?? activeLoadId,
        dungeonActorActionFromService(commandId, parameters)!)],
    )));
    context.services.set(DUNGEON_MOVEMENT_CONTROL_SERVICE_KEY, createDungeonMovementControl(() =>
      activeRuntime && activeRuntime.installedSystems?.movement !== false
        ? { loadId: activeLoadId, resolver: activeRuntime.movementResolver } : null));
    context.services.set(DUNGEON_TRAVERSAL_CONTROL_SERVICE_KEY, createDungeonTraversalControl(() =>
      activeRuntime && activeRuntime.installedSystems?.traversal !== false
        ? { loadId: activeLoadId, traversal: activeRuntime.traversal } : null));
    const obstacleControl: DungeonObstacleControl = {
      setActive(loadId, entityId, active) {
        if (!activeRuntime || activeLoadId !== loadId || assembly.isPaused || context.scheduler.isPaused) return false;
        if (activeRuntime.obstacleStates.get(entityId) === active) return true;
        setDungeonObstacleActive(activeRuntime, entityId, active);
        void commitRuntime('obstacle-state').catch(error => console.error('发布障碍状态失败。', error));
        return true;
      },
      subscribe(loadId, listener) {
        if (!activeRuntime || activeLoadId !== loadId || activeRuntime.installedSystems?.traversal === false) return () => {};
        return activeRuntime.traversal.subscribe(change => {
          if (activeLoadId === loadId && change.kind === 'obstacle-state-changed') listener();
        });
      },
    };
    context.services.set(DUNGEON_OBSTACLE_CONTROL_SERVICE_KEY, obstacleControl, {
      'obstacle.set-active'({ entityId, active }, { sessionId }) {
        if (typeof entityId !== 'string' || !entityId.trim() || entityId.length > 256 || typeof active !== 'boolean') {
          throw new Error('obstacle.set-active 需要有效的 entityId 和布尔值 active。');
        }
        return obstacleControl.setActive(sessionId ?? activeLoadId, entityId, active);
      },
    });
    const sceneView = createSceneEnvironmentViewController();
    const offSceneView = sceneView.subscribe(() => {
      const wasBusy = sceneEditingBusy;
      sceneEditingBusy = true; objectRegistration?.refresh();
      sceneEditingBusy = wasBusy; objectRegistration?.refresh();
    });
    const bindSceneEditing = (instance: DungeonMapSceneEnvironmentInstance, draft: DungeonSceneDraft) => createDungeonSceneEditing(instance, draft, {
      canEdit: () => !sceneEditingBusy && activeInstance === instance && !sceneView.isTransformed,
      changed: () => objectRegistration?.refresh(),
      display: preset => { if (activeInstance === instance) sceneView.setCurrent(instance, preset); },
    });
    context.services.set(DUNGEON_SCENE_ENVIRONMENT_VIEW_SERVICE_KEY, sceneView.consumer);
    const saveActiveRuntime = () => {
      if (!activePresetKey || !activeRuntime || !activeSpawn) return;
      const saveState = createDungeonRuntimeSaveState(activePresetKey, activeRuntime, activeSpawn);
      if (saveState) runtimeSaves.current[activePresetKey] = saveState;
      else delete runtimeSaves.current[activePresetKey];
      runtimeSaves.markChanged();
      runtimeStatesRegistration?.markChanged();
    };
    const offCheckpoint = context.labState.registerCheckpointGuard(operation => {
      if (!activePresetKey || pendingLoad || sessionMemory.current.status !== 'ready') {
        return { message: '请等待地牢地图准备完成后再存档或读档。' };
      }
      if (operation === 'save' && activeRuntime && (
        activeRuntime.playerMovement || (activeRuntime.installedSystems?.movement !== false
          && activeRuntime.movementResolver.isBusy(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID))
      )) {
        return { message: '请等待玩家当前动作完成后再保存。', wait: !assembly.isPaused };
      }
    });
    const readActiveDocumentForSave = () => {
      const entities = activeRuntime?.map.document.components['entity-data'];
      return activeLiveDocument && entities
        ? { ...activeLiveDocument, components: { ...activeLiveDocument.components, 'entity-data': entities } }
        : activeLiveDocument;
    };
    const readMapDeltaSnapshot = () => ({
      activePresetKey,
      activeDelta: activePresetKey && activeBaseDocument && activeLiveDocument
        ? dungeonMapDeltaStore.preview(activePresetKey, activeBaseDocument, readActiveDocumentForSave()!)
        : null,
      savedDeltas: dungeonMapDeltaStore.readAll(),
    });
    let lastDeltaSummary: {
      presetKey: string | null; sections: string[]; componentTypes: string[]; recordedMapKeys: string[];
    } | null = null;
    const deltaMemory = registerLabMemoryView(context.memory, 'dungeon.map-deltas', '地图差分摘要（最近结算）',
      () => ({ currentPresetKey: activePresetKey, lastCalculated: lastDeltaSummary && structuredClone(lastDeltaSummary) }));
    const refreshDeltaPanel = () => {
      const snapshot = readMapDeltaSnapshot();
      const changedComponents = snapshot.activeDelta?.changes.components;
      const baseComponents = activeBaseDocument?.components ?? {};
      lastDeltaSummary = {
        presetKey: snapshot.activePresetKey,
        sections: Object.keys(snapshot.activeDelta?.changes ?? {}),
        componentTypes: changedComponents
          ? [...new Set([...Object.keys(baseComponents), ...Object.keys(changedComponents)])].filter(key =>
            JSON.stringify(baseComponents[key]) !== JSON.stringify(changedComponents[key]))
          : [],
        recordedMapKeys: Object.keys(snapshot.savedDeltas),
      };
      deltaJson.textContent = JSON.stringify({
        activePresetKey: snapshot.activePresetKey,
        activeDelta: snapshot.activeDelta,
        savedDeltaPresetKeys: Object.keys(snapshot.savedDeltas),
        savedDeltas: snapshot.savedDeltas,
      }, null, 2);
      deltaMemory.markChanged();
    };
    const captureActiveMapDelta = () => {
      const document = readActiveDocumentForSave();
      if (!activePresetKey || !activeBaseDocument || !document) return null;
      const delta = dungeonMapDeltaStore.capture(activePresetKey, activeBaseDocument, document);
      refreshDeltaPanel();
      deltaStateRegistration?.markChanged();
      return delta;
    };

    const loadedStateRegistration = context.labState.registerReference({
      moduleId: 'dungeon-map-loader',
      key: 'loaded-dungeon',
      version: 1,
      value: sessionMemory,
      inspect: (memory) => {
        const loaded = memory.current, grid = gridMemory.current, player = playerState.current, obstacles = obstacleState.current;
        return loaded.loadId !== null && grid?.loadId === loaded.loadId && player?.loadId === loaded.loadId && obstacles?.loadId === loaded.loadId ? {
          loadId: loaded.loadId,
          presetKey: loaded.presetKey,
          mapId: loaded.mapId,
          mapSize: [grid.width, grid.height],
          playerPosition: { ...player.playerPosition },
          playerFacing: player.playerFacing,
          activeObstacleIds: [...obstacles.states]
            .filter(([, active]) => active)
            .map(([id]) => id),
        } : null;
      },
    });
    deltaStateRegistration = context.labState.registerReference({
      moduleId: 'dungeon-map-loader',
      key: 'map-deltas',
      version: 1,
      value: dungeonMapDeltaStore,
      inspect: (store) => store.readAll() as SavedDungeonMapDeltas,
      save: {
        serialize: (store) => {
          const saved = { ...store.readAll() };
          const document = readActiveDocumentForSave();
          if (activePresetKey && activeBaseDocument && document) {
            const delta = store.preview(activePresetKey, activeBaseDocument, document);
            if (delta) saved[activePresetKey] = delta;
            else delete saved[activePresetKey];
          }
          return saved as SavedDungeonMapDeltas;
        },
        validate: (saved, savedVersion) => {
          if (savedVersion !== 1) throw new Error(`地图 Delta 存档版本 ${savedVersion} 不受支持。`);
          return validateSavedDungeonMapDeltas(saved);
        },
        restore: (store, saved) => {
          store.replaceAll(saved);
          refreshDeltaPanel();
        },
        afterRestore: async (_store, { checkpoint }) => {
          if (checkpoint || !activePresetKey) return;
          restoringLabState = true;
          try { await loader.switchDungeon(activePresetKey); } finally { restoringLabState = false; }
        },
      },
    });
    runtimeStatesRegistration = context.labState.registerReference({
      moduleId: 'dungeon-map-loader',
      key: 'runtime-save-states',
      version: 1,
      value: runtimeSaves,
      inspect: (states) => structuredClone(states.current) as SavedDungeonRuntimeStates,
      save: {
        serialize: (states) => {
          const saved = structuredClone(states.current);
          if (activePresetKey && activeRuntime && activeSpawn) {
            const state = createDungeonRuntimeSaveState(activePresetKey, activeRuntime, activeSpawn);
            if (state) saved[activePresetKey] = state;
            else delete saved[activePresetKey];
          }
          return saved as SavedDungeonRuntimeStates;
        },
        validate: (saved, savedVersion) => {
          if (savedVersion !== 1) throw new Error(`地牢 Runtime 存档版本 ${savedVersion} 不受支持。`);
          return validateSavedDungeonRuntimeStates(saved);
        },
        restore: (states, saved) => {
          Object.keys(states.current).forEach((key) => delete states.current[key]);
          Object.entries(saved).forEach(([key, state]) => { states.current[key] = structuredClone(state as DungeonRuntimeSaveState); });
          runtimeSaves.markChanged();
        },
      },
    });

    const activeMapRegistration = context.labState.registerReference<null, string | null>({
      moduleId: 'dungeon-map-loader', key: 'active-map', version: 1, value: null,
      inspect: () => activePresetKey,
      save: {
        serialize: () => activePresetKey,
        validate(saved, version) {
          if (version !== 1 || (saved !== null && (typeof saved !== 'string' || !saved.trim()))) {
            throw new Error('存档中的目标地图无效。');
          }
          return saved;
        },
        restore() {},
        async loadCheckpoint(presetKey, checkpoint) {
          if (!presetKey) throw new Error('存档没有指定目标地图。');
          const read = (key: string) => checkpoint.read('dungeon-map-loader', key);
          const deltas = validateSavedDungeonMapDeltas(read('map-deltas'));
          const runtime = validateSavedDungeonRuntimeStates(read('runtime-save-states'));
          if (read('scene-transforms') === undefined) throw new Error('存档缺少场景变换数据。');
          const store = createDungeonMapDeltaStore();
          store.replaceAll(deltas);
          const maps = librariesReference.require().maps;
          for (const key of new Set([...Object.keys(deltas), ...Object.keys(runtime)])) {
            if (!Object.hasOwn(maps, key)) throw new Error(`存档引用了不存在的地图“${key}”。`);
            if (key !== presetKey && Object.hasOwn(deltas, key)) store.restore(key, maps[key]);
          }
          const loaded = await loader.switchDungeon(presetKey, {
            checkpoint: { store, runtime, apply: checkpoint.apply },
          });
          if (!loaded) throw new Error('本次读档已取消。');
        },
      },
    });

    const loader = {
      async switchDungeon(presetKey: string, options?: {
        entranceId?: string;
        reloadPresets?: boolean;
        checkpoint?: { store: DungeonMapDeltaStore; runtime: SavedDungeonRuntimeStates; apply: LabCheckpointLoad['apply'] };
      }): Promise<boolean> {
        if (checkpointSwitching) throw new Error('正在读取存档，请等待地图准备完成。');
        const checkpoint = options?.checkpoint;
        let libraries = librariesReference.require();
        if (!Object.hasOwn(libraries.maps, presetKey)) throw new Error(`找不到地牢预设“${presetKey}”。`);
        checkpointSwitching = Boolean(checkpoint);
        const loadId = ++generation;
        reloadMapButton.disabled = true;
        sceneEditingBusy = true; objectRegistration?.refresh();
        if (!checkpoint) assembly.beginSession(loadId);
        const releasePause = assembly.acquirePause();
        failedWarmupLayer?.dispose(); failedWarmupLayer = null;
        failedWarmupPause?.(); failedWarmupPause = null;
        let loadingLayer: ReturnType<typeof context.viewport.openHtmlLayer> | null = null;
        let abort: AbortController | null = null;
        let warming = false;
        try {
          if (!checkpoint) sessionInfo.begin(loadId, presetKey);
          if (!checkpoint && !restoringLabState) {
            saveActiveRuntime();
            captureActiveMapDelta();
          }
          pendingLoad?.abort();
          abort = new AbortController();
          pendingLoad = abort;
          if (options?.reloadPresets) {
            const [map, environments, shadows] = await Promise.all([
              loadDungeonMapDocumentV2(presetKey, undefined, { requireDevSource: true }),
              loadSceneEnvironmentDeclarations(),
              loadConfig<unknown>('shadowQualityPresets.json', {
                devApiPath: '/api/shadow-quality-presets',
                selectDevPayload: payload => (payload as Record<string, unknown>).data,
              }),
            ]);
            if (abort.signal.aborted || loadId !== generation) return false;
            libraries = {
              maps: { ...libraries.maps, [presetKey]: map },
              environments: parseSceneEnvironmentPresetLibrary(environments),
              shadows: parseShadowQualityPresetLibrary(shadows),
            };
          }
          const preset = libraries.maps[presetKey];
          const baseDocument = preset;
          const liveDocument = (checkpoint?.store ?? dungeonMapDeltaStore).restore(presetKey, baseDocument);
          const transitionIssues = validateDungeonTransitionDocument(liveDocument);
          if (transitionIssues.length) {
            throw new Error(`地图“${presetKey}”的入口/出口配置无效：${transitionIssues.map(({ message }) => message).join(' ')}`);
          }
          const binding = resolveDungeonDocumentSceneEnvironment(liveDocument, libraries.environments);
          if (binding.preset.renderWarmup?.enabled) {
            loadingLayer = context.viewport.openHtmlLayer({ id: `dungeon:loading:${loadId}`, title: '场景准备',
              mode: 'overlay', interactive: true, initiallyVisible: true, closable: false, pauseBabylonRendering: true });
            Object.assign(loadingLayer.root.style, { background: '#091118', zIndex: '10000' });
            Object.assign(loadingLayer.content.style, { display: 'grid', placeItems: 'center', height: '100%', color: '#d6e9e0' });
            loadingLayer.content.textContent = '正在加载场景……';
          }
          let instance: DungeonMapSceneEnvironmentInstance;
          try {
            instance = await createDungeonDocumentSceneEnvironmentAsync(
              context.scene, liveDocument, libraries.environments,
              { shadowQualityPresets: libraries.shadows, signal: abort.signal, staged: true },
            );
          } catch (error) {
            if (abort.signal.aborted || loadId !== generation) return false;
            throw error;
          }
          if (loadId !== generation) { instance.dispose(); return false; }
          if (visualPreparers.size) {
            const sceneInstance = instance;
            const releases: (() => void)[] = [];
            instance = { ...sceneInstance, dispose() {
              try { while (releases.length) releases.pop()!(); }
              finally { sceneInstance.dispose(); }
            } };
            try {
              for (const prepare of visualPreparers) {
                const release = await prepare({ loadId, document: liveDocument, layout: binding.component, root: instance.root, signal: abort.signal });
                if (release) releases.push(release);
                if (abort.signal.aborted || loadId !== generation) { instance.dispose(); return false; }
              }
            } catch (error) { instance.dispose(); throw error; }
          }
          let committed = false;
          try {
            const spawn = resolveDungeonDocumentPlayerSpawn(liveDocument, libraries.environments);
            let candidatePlayer!: DungeonPlayerStateData;
            let candidateObstacles!: DungeonObstacleStateData;
            let candidateTraversal: DungeonTraversalOwnedData | null = null;
            let candidateMovement: DungeonMovementOwnedData | null = null;
            const runtime = assembly.create(liveDocument, spawn, {
              player: (binding, facing) => candidatePlayer = allocateDungeonPlayerStateData(loadId, presetKey, binding, facing),
              obstacles: bindings => candidateObstacles = allocateDungeonObstacleStateData(loadId, presetKey, bindings),
              traversal: map => candidateTraversal = allocateDungeonTraversalStateData(loadId, presetKey, map.width * map.height),
              movement: traversal => candidateMovement = allocateDungeonMovementStateData(loadId, presetKey,
                traversal.occupantIdsByTile.length, regularGrid(traversal.map.document.grid)?.pointCount ?? traversal.map.topology.pointIds.length),
            });
            if (runtime.installedSystems?.movement !== false) runtime.movementResolver.externallyDriven = true;
            const saved = (checkpoint ? checkpoint.runtime : runtimeSaves.current)[presetKey];
            const warnings = saved
              ? applyDungeonRuntimeSaveState(runtime, saved, (position) => resolveDungeonMapTileWorldLayout(
                spawn.sceneEnvironmentComponent, liveDocument.grid.width, liveDocument.grid.height,
                position.tileX, position.tileY,
              ).center).warnings
              : [];
            if (checkpoint && warnings.length) throw new Error(warnings.join(' '));
            if (options?.entranceId) {
              const entrance = findDungeonDocumentEntrance(liveDocument, options.entranceId);
              applyDungeonEntranceToRuntime(runtime, entrance, spawn.sceneEnvironmentComponent);
            }
            assembly.prepare(runtime, loadId);
            resolveDungeonPlayerArrival(runtime, { resolveWorldPosition: (x, y) => resolveDungeonMapTileWorldLayout(
              spawn.sceneEnvironmentComponent, liveDocument.grid.width, liveDocument.grid.height, x, y,
            ).center });
            if (checkpoint) {
              const oldRoot = activeInstance?.root;
              const wasEnabled = oldRoot?.isEnabled() ?? false;
              if (binding.preset.renderWarmup?.enabled) {
                oldRoot?.setEnabled(false);
                instance.root.setEnabled(true);
                try {
                  await warmupSceneRendering(context.scene, binding.preset.renderWarmup, {
                    signal: abort.signal,
                    onProgress: message => { if (loadingLayer) loadingLayer.content.textContent = message; },
                  });
                } finally {
                  if (!instance.root.isDisposed()) instance.root.setEnabled(false);
                  if (oldRoot && !oldRoot.isDisposed()) oldRoot.setEnabled(wasEnabled);
                }
              }
              if (abort.signal.aborted || loadId !== generation) { instance.dispose(); return false; }
              await checkpoint.apply();
              if (abort.signal.aborted || loadId !== generation) { instance.dispose(); return false; }
              assembly.beginSession(loadId);
              sessionInfo.begin(loadId, presetKey);
            }
            const sceneDraft = getSceneDraft(binding.preset);
            const obstacles = runtime.obstacles;
            const previousPresetKey = activePresetKey;
            const previousInstance = activeInstance;
            const previousSceneEditing = sceneEditing;
            if (options?.reloadPresets) librariesReference.replace(libraries);
            activeInstance = instance;
            activeSceneBase = binding.preset;
            sceneEditing = bindSceneEditing(instance, sceneDraft);
            sceneEditing.sync();
            objectRegistration?.refresh(); previousSceneEditing?.dispose();
            activePresetKey = presetKey;
            resetActorActionSession();
            activeRuntime = runtime;
            entityDataMemory.replace(createDungeonEntityDataView(runtime.map.document));
            actionPause?.(); actionPause=null;
            actionStatus.textContent=''; actionDetails.hidden=true; reloadActions.hidden=true;
            activeSpawn = spawn;
            activeBaseDocument = baseDocument;
            activeLiveDocument = liveDocument;
            activeLoadId = loadId;
            runtimeRevision = 0;
            committed = true;
            previousInstance?.root.setEnabled(false);
            instance.root.setEnabled(true);
            objectRegistration?.refresh();
            context.scene.clearColor = Color4.FromHexString(binding.preset.clearColor);
            deformationMemory.replace(createDungeonDeformationData(loadId, presetKey, liveDocument));
            overheadMemory.replace(createDungeonOverheadSettingsData(loadId, presetKey, liveDocument));
            transitionMemory.replace(createDungeonTransitionData(loadId, presetKey, liveDocument));
            gridMemory.replace(createDungeonGridData(loadId, presetKey, runtime.map, binding.component));
            movementMemory.replace(candidateMovement);
            traversalMemory.replace(candidateTraversal);
            obstaclesMemory.replace(createDungeonObstaclesData(loadId, presetKey, obstacles));
            playerState.replace(candidatePlayer);
            obstacleState.replace(candidateObstacles);
            playerSpawn.replace(createDungeonPlayerSpawnData(loadId, presetKey, spawn));
            try {
              loadedStateRegistration.markChanged();
              mapKey.value = presetKey;
              sceneKey.value = binding.component.presetKey;
              json.textContent = JSON.stringify({ loadId, presetKey, mapId: liveDocument.identity.id,
                mapSize: [liveDocument.grid.width, liveDocument.grid.height],
                obstacleIds: obstacles.map(({ entity }) => entity.id), runtimeSaveWarnings: warnings }, null, 2);
              refreshDeltaPanel();
              status.textContent = '正在完成场景准备……';
            } catch (error) {
              console.error('Session 已提交，但 Loader 面板更新失败。', error);
            }
            try {
              await context.communication.publish(
                dungeonMapChangedEvent,
                { loadId, revision: runtimeRevision, previousPresetKey, presetKey,
                  mapId: liveDocument.identity.id,
                  width: liveDocument.grid.width,
                  height: liveDocument.grid.height },
              );
            } catch (error) {
              console.error('Session 已提交，但 Lab 观察界面更新失败。', error);
            }
            try {
              if (abort.signal.aborted || loadId !== generation) return false;
              warming = Boolean(binding.preset.renderWarmup?.enabled);
              if (!checkpoint) await warmupSceneRendering(context.scene, binding.preset.renderWarmup, {
                signal: abort.signal,
                onProgress: message => { if (loadingLayer) loadingLayer.content.textContent = message; status.textContent = message; },
              });
              if (abort.signal.aborted || loadId !== generation) return false;
              assembly.commitSession(loadId, runtime);
              sessionInfo.commit(loadId, presetKey, liveDocument.identity.id);
              loadedStateRegistration.markChanged();
              status.textContent = warnings.length ? warnings.join(' ') : `地图已切换到“${preset.identity.name}”。`;
            } finally {
              previousInstance?.dispose();
            }
            return loadId === generation;
          } catch (error) { if (!committed) instance.dispose(); throw error; }
        } catch (error) {
          if (abort?.signal.aborted || loadId !== generation) return false;
          if (checkpoint && activeLoadId !== loadId) throw error;
          sessionInfo.fail(loadId, error); assembly.failSession(loadId, error);
          status.textContent = `场景准备失败：${String(error)}`;
          if (warming && loadingLayer) {
            activeInstance?.root.setEnabled(false);
            failedWarmupPause = assembly.acquirePause();
            loadingLayer.content.textContent = status.textContent;
            const retry = document.createElement('button'); retry.textContent = '重新加载';
            retry.addEventListener('click', () => { void loader.switchDungeon(presetKey).catch(console.error); });
            loadingLayer.content.append(retry);
            failedWarmupLayer = loadingLayer; loadingLayer = null;
          }
          throw error;
        } finally {
          if (checkpoint) checkpointSwitching = false;
          if (loadId === generation) {
            reloadMapButton.disabled = !activePresetKey;
            sceneEditingBusy = false; objectRegistration?.refresh();
          }
          if (pendingLoad === abort) pendingLoad = null;
          loadingLayer?.dispose(); releasePause();
        }
      },
      dispose() {
        removeReloadMapButton();
        objectRegistration?.dispose();
        offSceneView(); sceneEditing?.dispose(); sceneEditing = null; sceneDraftState.unregister(); sceneDrafts.clear();
        stopSimulation();
        actionPause?.(); actionPause=null;
        generation += 1;
        pendingLoad?.abort();
        pendingLoad = null;
        failedWarmupLayer?.dispose(); failedWarmupLayer = null;
        failedWarmupPause?.(); failedWarmupPause = null;
        saveActiveRuntime();
        try { captureActiveMapDelta(); } catch (error) { console.error('无法保存当前地图 Delta。', error); }
        sceneView.setCurrent(null, null);
        activeInstance?.dispose();
        activeInstance = null;
        activePresetKey = null;
        resetActorActionSession();
        activeRuntime = null;
        entityDataMemory.replace(null);
        agentCommandSession = null;
        playerCommandSession = null;
        activeSpawn = null;
        activeBaseDocument = null;
        activeLiveDocument = null;
        deformationMemory.replace(null);
        overheadMemory.replace(null);
        transitionMemory.replace(null);
        gridMemory.replace(null);
        movementMemory.replace(null);
        traversalMemory.replace(null);
        obstaclesMemory.replace(null);
        playerState.replace(null);
        obstacleState.replace(null);
        playerSpawn.replace(null);
        sessionInfo.clear();
        loadedStateRegistration.markChanged();
      },
    };
    reloadMapButton.addEventListener('click', () => { void (async () => {
      const key = activePresetKey;
      if (!key || pendingLoad || reloadMapButton.disabled) return;
      reloadMapButton.textContent = '正在重新加载…';
      try {
        if (await loader.switchDungeon(key, { reloadPresets: true })) context.ui.setStatus(`已重新加载当前地图：${key}`);
      } catch (error) {
        context.ui.setStatus(`重新加载地图失败：${error instanceof Error ? error.message : String(error)}`, true);
      } finally {
        reloadMapButton.textContent = '重新加载当前地图';
      }
    })(); });
    reloadActions.addEventListener('click',async()=>{
      if(!activePresetKey)return;
      reloadActions.disabled=true;
      try {await loader.switchDungeon(activePresetKey);}
      catch(error){actionStatus.textContent=error instanceof Error?error.message:String(error);}
      finally {reloadActions.disabled=false;}
    });
    context.communication.handle(dungeonMapSwitchRequest, async ({ presetKey, entranceId }) => ({
      loaded: await loader.switchDungeon(presetKey, { entranceId }),
      presetKey,
    }));
    async function commitRuntime(reason: DungeonRuntimeCommitRequest['reason']) {
      const presetKey = activePresetKey;
      if (!presetKey || !activeRuntime) {
        return { committed: false, loadId: activeLoadId, revision: runtimeRevision, presetKey };
      }
      const revision = ++runtimeRevision;
      loadedStateRegistration.markChanged();
      playerState.markChanged();
      obstacleState.markChanged();
      await context.communication.publish(dungeonRuntimeChangedEvent, {
        reason, loadId: activeLoadId, revision, presetKey,
      });
      return { committed: true, loadId: activeLoadId, revision, presetKey };
    }
    context.communication.handle(dungeonRuntimeCommitRequest, ({ reason }) => commitRuntime(reason));
    context.communication.handle(dungeonRuntimeSaveStatesRequest, () => structuredClone(runtimeSaves.current));
    context.communication.handle(dungeonMapDeltaCommitRequest, () => {
      if (!activePresetKey || !activeBaseDocument || !activeLiveDocument) {
        return { committed: false, presetKey: activePresetKey, delta: null };
      }
      const delta = captureActiveMapDelta();
      return { committed: true, presetKey: activePresetKey, delta };
    });
    context.communication.handle(dungeonMapDeltasRequest, () => readMapDeltaSnapshot());
    const refreshDelta = () => {
      try {
        const delta = captureActiveMapDelta();
        status.textContent = delta
          ? `已结算地图“${activePresetKey}”的结构 Delta。`
          : activePresetKey ? `地图“${activePresetKey}”与基础预设一致。` : '尚未加载地图。';
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : '地图 Delta 计算失败。';
      }
    };
    deltaRefreshButton.addEventListener('click', refreshDelta);
    return {
      dispose() {
        deltaRefreshButton.removeEventListener('click', refreshDelta);
        offCheckpoint();
        activeMapRegistration.unregister();
        loader.dispose();
        deltaMemory.dispose();
        sceneView.dispose();
        offSessionStatus();
        assembly.dispose();
        visualPreparers.clear();
        context.services.delete(DUNGEON_MAP_VISUAL_PREPARATION);
        runtimeStatesRegistration?.unregister();
        deltaStateRegistration?.unregister();
        loadedStateRegistration.unregister();
        context.services.delete(DUNGEON_RUNTIME_ASSEMBLY_SERVICE_KEY);
        context.services.delete(actorControlToken);
        context.services.delete(DUNGEON_AGENT_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_TRANSITION_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_INTERACTION_CONTROL);
        context.services.delete(DUNGEON_PLAYER_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_MOVEMENT_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_TRAVERSAL_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_OBSTACLE_CONTROL_SERVICE_KEY);
        context.services.delete(DUNGEON_SCENE_ENVIRONMENT_VIEW_SERVICE_KEY);
      },
    };
  },
};
