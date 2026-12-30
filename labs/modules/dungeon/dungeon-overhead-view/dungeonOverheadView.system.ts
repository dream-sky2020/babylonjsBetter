import { createDungeonOverheadViewPanel } from './dungeonOverheadView.panel';
import { controlSetting } from '@/labs/kit/settings/LabSettingsStore';
import { DUNGEON_OVERHEAD_SETTINGS_MEMORY, readDungeonOverheadSettingsData } from './dungeonOverhead.memory';
import { DUNGEON_GRID_MEMORY } from '../dungeon-grid/dungeonGrid.memory';
import { DEFAULT_OVERHEAD_VIEW, parseOverheadView, resolveOverheadView, selectDungeonDisplayView, type DungeonOverheadViewConfig, type DungeonViewConsumer, type DungeonViewLease, type ResolvedDungeonView } from '@/core/dungeon-view/dungeonOverheadView.ts';
import { type LabModule } from '@/labs/kit';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';
import { DUNGEON_SCENE_ENVIRONMENT_VIEW_SERVICE_KEY } from '../dungeon-map-loader/dungeonMapLoader.view';
import { DUNGEON_PLAYER_CAMERA_SERVICE_KEY, type DungeonPlayerCameraService } from '../dungeon-player-camera/dungeonPlayerCamera.references';
import { DUNGEON_PLAYER_CAMERA_VIEW_SERVICE_KEY } from '../dungeon-player-camera/dungeonPlayerCamera.view';
import { PLAYER_MOVEMENT_VIEW_SERVICE_KEY } from '../player-movement/playerMovement.view';
import { DUNGEON_GRID_VIEW_SERVICE_KEY } from '../dungeon-grid/dungeonGrid.view';
import { DUNGEON_TRAVERSAL_VIEW_SERVICE_KEY } from '../dungeon-traversal/dungeonTraversal.view';
import { DUNGEON_MOVEMENT_VIEW_SERVICE_KEY } from '../dungeon-movement/dungeonMovement.view';
import { DUNGEON_OBSTACLE_VIEW_SERVICE_KEY } from '../dungeon-obstacle/dungeonObstacle.view';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from './dungeonOverheadView.references';

type Settings = { enabled: boolean; draft: DungeonOverheadViewConfig | null };
const validateSettings = (value: unknown, version: number): Settings => {
  if (version !== 1 || !value || typeof value !== 'object') throw new Error('俯视设置版本或格式无效');
  const v = value as Record<string, unknown>;
  if (typeof v.enabled !== 'boolean') throw new Error('enabled 必须为布尔值');
  return { enabled: v.enabled, draft: v.draft === null ? null : parseOverheadView(v.draft) };
};

/** Optional coordinator: consumers own their resources; map data remains authoritative. */

export const setupDungeonOverheadViewSystem: LabModule['setup'] = context => {
  const mapSettingsMemory = context.memory.acquire(DUNGEON_OVERHEAD_SETTINGS_MEMORY);
  const gridMemory = context.memory.acquire(DUNGEON_GRID_MEMORY);
  const camera = context.services.get<DungeonPlayerCameraService>(DUNGEON_PLAYER_CAMERA_SERVICE_KEY);
  const consumers = [PLAYER_MOVEMENT_VIEW_SERVICE_KEY, DUNGEON_GRID_VIEW_SERVICE_KEY, DUNGEON_TRAVERSAL_VIEW_SERVICE_KEY, DUNGEON_MOVEMENT_VIEW_SERVICE_KEY, DUNGEON_OBSTACLE_VIEW_SERVICE_KEY, DUNGEON_PLAYER_CAMERA_VIEW_SERVICE_KEY, DUNGEON_SCENE_ENVIRONMENT_VIEW_SERVICE_KEY]
    .map(key => context.services.get<DungeonViewConsumer>(key));
  const {
    status, fields, restoreDisplayInFirstPerson, toggle, transitionControls,
    apply, reset, labels, panel
  } = createDungeonOverheadViewPanel(context);
  const settings: Settings = { enabled: true, draft: null };
  let rememberedDraft: Partial<DungeonOverheadViewConfig> = {};
  let leases: DungeonViewLease[] = [];
  let resolved: ResolvedDungeonView | null = null;
  let effective: ResolvedDungeonView | null = null;
  let displayed: ResolvedDungeonView | null = null;
  const viewListeners = new Set<() => void>();
  let transitionApply: (() => void) | null = null;
  let previousMode: DungeonPlayerCameraService['mode'] | null = null;
  let updating = false;
  const release = () => {
    const owned = leases; leases = []; resolved = null; effective = null; displayed = null;
    owned.forEach(lease => lease.release());
    const restore = previousMode; previousMode = null;
    if (restore !== null) camera.setMode(restore);
  };
  const syncEffective = () => {
    if (updating) return;
    const next = camera.mode === 'overhead' && camera.bindingEnabled ? resolved : null;
    const nextDisplay = camera.bindingEnabled && camera.mode === 'first-person'
      ? selectDungeonDisplayView(null, resolved) : next;
    const before = displayed;
    try { leases.forEach(lease => lease.apply(nextDisplay)); effective = next; displayed = nextDisplay; }
    catch (error) { leases.forEach(lease => lease.apply(before)); throw error; }
    viewListeners.forEach(listener => listener());
    status.textContent = !resolved ? '原布局：没有启用的地图配置或测试草稿。'
      : !effective ? displayed ? '俯视相机已暂停；地图显示比例在当前视角继续生效。' : '俯视显示已暂停；地图恢复原比例。'
        : `${settings.draft ? '测试草稿' : '地图组件'} · ${resolved.config.pitchDeg}° · X ${resolved.scaleX.toFixed(3)} / Z ${resolved.scaleZ.toFixed(3)}；不改变移动数据。`;
  };
  const syncForm = () => {
    const config = settings.draft ?? resolved?.config ?? DEFAULT_OVERHEAD_VIEW;
    fields.forEach((input, key) => { input.value = String(config[key]); });
    restoreDisplayInFirstPerson.input.checked = config.restoreDisplayInFirstPerson;
    toggle.input.checked = settings.enabled;
    syncApplicableFields();
  };
  const syncApplicableFields = () => {
    fields.get('orthographicSize')!.disabled = fields.get('projection')!.value !== 'orthographic';
    fields.get('screenAspect')!.disabled = fields.get('proportion')!.value !== 'compensate';
    for (const key of ['scaleX', 'scaleZ'] as const) fields.get(key)!.disabled = fields.get('proportion')!.value !== 'manual';
  };
  const reconcile = () => {
    updating = true;
    try {
      const loaded = mapSettingsMemory.current, grid = gridMemory.current;
      const ready = loaded && grid && loaded.loadId === grid.loadId;
      if (ready && Object.keys(rememberedDraft).length) {
        const overrides = rememberedDraft; rememberedDraft = {};
        const base = settings.draft ?? (!loaded.error && loaded.hasMapSettings ? readDungeonOverheadSettingsData(loaded) : DEFAULT_OVERHEAD_VIEW);
        try { settings.draft = parseOverheadView({ ...base, ...overrides }); registration.markChanged(); }
        catch { /* Independently saved fields can be incompatible with the new map's projection. */ }
      }
      if (settings.enabled && ready && !settings.draft && loaded.error) throw new Error(loaded.error);
      const config = settings.enabled && ready ? settings.draft
        ?? (loaded.hasMapSettings ? readDungeonOverheadSettingsData(loaded) : null) : null;
      const next = config && grid ? resolveOverheadView(config, grid.mapOffset, grid.tileSize) : null;
      if (!next) release();
      else {
        if (!leases.length) {
          try { consumers.forEach(consumer => leases.push(consumer.acquire('dungeon-overhead-view'))); }
          catch (error) { release(); throw error; }
          previousMode = camera.mode;
          if (camera.bindingEnabled) camera.setMode('overhead');
        }
        resolved = next;
      }
    } catch (error) {
      release(); viewListeners.forEach(listener => listener()); throw error;
    } finally { updating = false; }
    syncEffective(); syncForm();
  };
  const safelyReconcile = () => { try { reconcile(); } catch (error) { status.textContent = String(error); } };
  const registration = context.labState.registerReference({ moduleId: 'dungeon-overhead-view', key: 'settings', version: 1, value: settings,
    inspect: value => ({ ...value }), save: {
      serialize: value => ({ ...value }), validate: validateSettings,
      restore: (value, saved) => { Object.assign(value, saved); }, afterRestore: safelyReconcile,
    },
  });
  const service: DungeonOverheadViewService = {
    get view() { return effective; },
    get configuredView() { return resolved; },
    get displayedView() { return displayed; },
    subscribe(listener) { viewListeners.add(listener); return () => { viewListeners.delete(listener); }; },
    mountTransitionControl(row, applyTransition) {
      if (transitionApply) throw new Error('切换视角设置已被其他模块接入');
      transitionControls.append(row); transitionApply = applyTransition;
      return () => { if (transitionApply !== applyTransition) return; transitionApply = null; row.remove(); };
    },
    setDraft(config) { settings.draft = config === null ? null : parseOverheadView(config); reconcile(); registration.markChanged(); },
    setEnabled(enabled) { settings.enabled = enabled; reconcile(); registration.markChanged(); },
  };
  context.services.set(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, service);
  apply.addEventListener('click', () => {
    try {
      const raw = { ...Object.fromEntries([...fields].map(([key, input]) => [key, input instanceof HTMLSelectElement ? input.value : Number(input.value)])),
        restoreDisplayInFirstPerson: restoreDisplayInFirstPerson.input.checked };
      const config = parseOverheadView(raw);
      transitionApply?.();
      service.setDraft(config);
    } catch (error) { status.textContent = String(error); }
  });
  reset.addEventListener('click', () => { settings.draft = null; safelyReconcile(); registration.markChanged(); });
  toggle.input.addEventListener('change', () => { settings.enabled = toggle.input.checked; safelyReconcile(); registration.markChanged(); });
  fields.get('projection')!.addEventListener('change', syncApplicableFields);
  fields.get('proportion')!.addEventListener('change', syncApplicableFields);
  const offCamera = camera.subscribe(syncEffective);
  const offMap = context.communication.on(dungeonMapChangedEvent, event => {
    if (mapSettingsMemory.current?.loadId === event.loadId) safelyReconcile();
  });
  safelyReconcile();
  const rememberedSettings = context.ui.registerSettings('dungeon-overhead-view', [
    controlSetting('enabled', '启用俯视显示协调', toggle.input, { write: value => { settings.enabled = value === true; } }),
    controlSetting('restore-in-first-person', '切到第一人称时恢复原比例', restoreDisplayInFirstPerson.input, {
      write: value => { rememberedDraft.restoreDisplayInFirstPerson = value === true; },
    }),
    ...[...fields].map(([key, input]) => controlSetting(key, labels[key], input, {
      valid: value => {
        try { parseOverheadView({ ...DEFAULT_OVERHEAD_VIEW, proportion: 'original', [key]: value }); return true; }
        catch { return false; }
      },
      write: value => { Object.assign(rememberedDraft, { [key]: value }); },
    })),
  ], () => { safelyReconcile(); registration.markChanged(); });
  return () => {
    rememberedSettings.dispose();
    offCamera(); offMap(); updating = true; release(); viewListeners.forEach(listener => listener()); viewListeners.clear(); registration.unregister();
    context.services.delete(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY); panel.root.remove();
  };
};
