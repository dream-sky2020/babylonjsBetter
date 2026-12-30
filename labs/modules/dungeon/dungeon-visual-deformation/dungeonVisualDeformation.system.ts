import { createDungeonVisualDeformationPanel } from './dungeonVisualDeformation.panel';
import { controlSetting } from '@/labs/kit/settings/LabSettingsStore';
import { DUNGEON_DEFORMATION_SETTINGS_MEMORY, readDungeonDeformationData } from './dungeonDeformation.memory';
import { DEFAULT_DEFORMATION_SETTINGS, parseDeformationSettings, selectDeformationView, type DeformationSettings, type DeformationRule } from '@/core/render-deformation/deformation.ts';
import { getVisualDeformationRegistry } from '@/core/render-deformation/visualDeformationRegistry.ts';
import { type LabModule } from '@/labs/kit';
import { DUNGEON_OVERHEAD_VIEW_SERVICE_KEY, type DungeonOverheadViewService } from '../dungeon-overhead-view/dungeonOverheadView.references';
import { dungeonMapChangedEvent } from '../dungeon-map-loader/dungeonMapLoader.protocol';

export const DUNGEON_VISUAL_DEFORMATION_SERVICE_KEY = 'dungeon:visual-deformation';
export type DungeonVisualDeformationService = { setDraft(settings: DeformationSettings | null): void; readonly settings: DeformationSettings };

export const setupDungeonVisualDeformationSystem: LabModule['setup'] = context => {
  const view = context.services.get<DungeonOverheadViewService>(DUNGEON_OVERHEAD_VIEW_SERVICE_KEY);
  const settingsMemory = context.memory.acquire(DUNGEON_DEFORMATION_SETTINGS_MEMORY);
  const registry = getVisualDeformationRegistry(context.scene);
  let lease: ReturnType<typeof registry.acquire> | null = null;
  const {
    ruleInputs, numbers, mode, restoreOutsideOverhead, selection,
    rulesBox, addRule, refreshRuleSummaries, targetSummary, targets,
    targetList, targetSearch, targetCount, status, apply,
    reset, panel
  } = createDungeonVisualDeformationPanel(context, () => rememberedSettings.capture('rules'));
  const state: { draft: DeformationSettings | null } = { draft: null };
  let current = structuredClone(DEFAULT_DEFORMATION_SETTINGS);
  let rememberedDraft: Partial<Omit<DeformationSettings, 'config'>> = {};
  let rememberedConfig: Partial<DeformationSettings['config']> = {};
  const readRules = () => ruleInputs.map(row => ({
    selector: row.selector.value as DeformationRule['selector'], value: row.value.value,
    strength: row.strength.valueAsNumber,
  })).filter(rule => rule.selector !== 'id' || !rule.value.startsWith('runtime:'));
  const applicable = () => {
    numbers.get('shear')!.disabled = mode.value !== 'manual'; numbers.get('referencePitchDeg')!.disabled = mode.value !== 'automatic';
  };
  mode.onchange = applicable;
  const syncForm = () => {
    restoreOutsideOverhead.input.checked = current.restoreOutsideOverhead;
    selection.value = current.selection; mode.value = current.config.mode;
    numbers.forEach((input, key) => { input.value = String(current.config[key as keyof typeof current.config]); });
    rulesBox.replaceChildren(); ruleInputs.length = 0; current.rules.forEach(rule => addRule(rule)); refreshRuleSummaries(); applicable();
  };
  const renderTargets = () => {
    const all = registry.list();
    targetSummary.textContent = `可选对象 · ${all.filter(target => target.supported).length} / ${all.length} 可变形`;
    if (!targets.open) { targetList.replaceChildren(); return; }
    const query = targetSearch.value.trim().toLocaleLowerCase();
    const filtered = all.filter(target => !query || `${target.label} ${target.groupId} ${target.id} ${target.status}`.toLocaleLowerCase().includes(query));
    const visible = filtered.slice(0, 50);
    targetCount.textContent = `显示 ${visible.length} / ${filtered.length} 个对象；对象规则优先于标签、分组和类型，同级后条覆盖。`;
    targetList.replaceChildren();
    for (const target of visible) {
      const row = document.createElement('div'); row.className = 'lab-deformation-target-entry';
      const label = document.createElement('div');
      const name = document.createElement('strong'); name.textContent = target.label;
      const detail = document.createElement('small'); detail.textContent = `${target.groupId} · ${target.status}`;
      label.append(name, detail);
      const button = document.createElement('button'); button.type = 'button'; button.textContent = target.persistent ? '添加规则' : '添加临时规则'; button.disabled = !target.supported;
      button.onclick = () => {
        const rule = addRule({ selector: 'id', value: target.id, strength: 1 }, true);
        selection.value = 'rules'; targets.open = false;
        rememberedSettings.capture('selection'); rememberedSettings.capture('rules');
        rule.scrollIntoView({ block: 'nearest' });
      };
      row.append(label, button); targetList.append(row);
    }
  };
  targets.addEventListener('toggle', renderTargets);
  targetSearch.addEventListener('input', renderTargets);
  const reconcile = () => {
    try {
      const mapSettings = settingsMemory.current;
      if (mapSettings && (Object.keys(rememberedDraft).length || Object.keys(rememberedConfig).length)) {
        const base = state.draft ?? (!mapSettings.error ? readDungeonDeformationData(mapSettings) : null)
          ?? { ...DEFAULT_DEFORMATION_SETTINGS, enabled: true };
        state.draft = parseDeformationSettings({ ...base, ...rememberedDraft, config: { ...base.config, ...rememberedConfig } });
        rememberedDraft = {}; rememberedConfig = {}; registration.markChanged();
      }
      if (!state.draft && mapSettings?.error) throw new Error(mapSettings.error);
      current = state.draft ?? (mapSettings ? readDungeonDeformationData(mapSettings) : null)
        ?? { ...structuredClone(DEFAULT_DEFORMATION_SETTINGS), enabled: true };
      const deformationView = selectDeformationView(current, view.view?.config ?? null, view.configuredView?.config ?? null);
      if (!current.enabled || !deformationView) { lease?.release(); lease = null; }
      else { lease ??= registry.acquire('dungeon-visual-deformation'); lease.apply(current, deformationView); }
      status.textContent = !current.enabled ? '地图组件或测试草稿已关闭变形。'
        : !deformationView ? view.configuredView && current.restoreOutsideOverhead ? '已按设置恢复原形：当前未处于俯视视角。' : '已暂停：等待有效俯视配置。'
          : current.config.mode === 'automatic' && deformationView.projection !== 'orthographic' ? '自动补偿只在正交俯视生效；透视可选手动倾斜。'
            : `${state.draft ? '测试草稿' : '地图组件'} · ${view.view ? '当前' : '沿用配置的'}俯角 ${deformationView.pitchDeg}°。脚底固定，不重复缩放格子。`;
      syncForm();
    } catch (error) {
      lease?.release(); lease = null; status.textContent = String(error);
    }
  };
  const registration = context.labState.registerReference({ moduleId: 'dungeon-visual-deformation', key: 'settings', version: 1, value: state,
    inspect: value => ({ draft: value.draft }), save: {
      serialize: value => ({ draft: value.draft ? { ...value.draft, rules: value.draft.rules.filter(r => r.selector !== 'id' || !r.value.startsWith('runtime:')) } : null }),
      validate: (value, version) => {
        if (version !== 1 || !value || typeof value !== 'object' || !('draft' in value)) throw new Error('变形快照格式无效');
        return { draft: value.draft === null ? null : parseDeformationSettings(value.draft) };
      }, restore: (value, saved) => { value.draft = saved.draft; }, afterRestore: reconcile,
    },
  });
  const service: DungeonVisualDeformationService = {
    get settings() { return structuredClone(current); },
    setDraft(settings) { state.draft = settings === null ? null : parseDeformationSettings(settings); reconcile(); registration.markChanged(); },
  };
  context.services.set(DUNGEON_VISUAL_DEFORMATION_SERVICE_KEY, service);
  restoreOutsideOverhead.input.addEventListener('change', () => {
    service.setDraft({ ...current, restoreOutsideOverhead: restoreOutsideOverhead.input.checked });
  });
  const unmountTransitionControl = view.mountTransitionControl(restoreOutsideOverhead.row, () => {
    if (restoreOutsideOverhead.input.checked !== current.restoreOutsideOverhead) {
      service.setDraft({ ...current, restoreOutsideOverhead: restoreOutsideOverhead.input.checked });
    }
  });
  apply.onclick = () => {
    try { service.setDraft(parseDeformationSettings({ enabled: true, restoreOutsideOverhead: restoreOutsideOverhead.input.checked, selection: selection.value,
      config: { mode: mode.value, ...Object.fromEntries([...numbers].map(([key, input]) => [key, Number(input.value)])) },
      rules: ruleInputs.map(row => ({ selector: row.selector.value, value: row.value.value, strength: Number(row.strength.value) })),
    })); } catch (error) { status.textContent = String(error); }
  };
  reset.onclick = () => service.setDraft(null);
  const offView = view.subscribe(reconcile);
  const offMap = context.communication.on(dungeonMapChangedEvent, event => {
    if (settingsMemory.current?.loadId === event.loadId) reconcile();
  });
  const offTargets = registry.subscribe(renderTargets); reconcile(); renderTargets();
  const numberLabels = {
    strength: '默认强度', referencePitchDeg: '参考俯角', heightScale: '高度倍率', shear: '手动倾斜量',
  };
  const rememberedSettings = context.ui.registerSettings('dungeon-visual-deformation', [
    controlSetting('restore-outside-overhead', '离开俯视视角时恢复物体原形', restoreOutsideOverhead.input, {
      write: value => { rememberedDraft.restoreOutsideOverhead = value === true; },
    }),
    controlSetting('selection', '作用范围', selection, { write: value => { rememberedDraft.selection = value as DeformationSettings['selection']; } }),
    controlSetting('mode', '变形方式', mode, { write: value => { rememberedConfig.mode = value as DeformationSettings['config']['mode']; } }),
    ...[...numbers].map(([key, input]) => controlSetting(key, numberLabels[key as keyof typeof numberLabels], input, {
      write: value => { Object.assign(rememberedConfig, { [key]: value }); },
    })),
    {
      key: 'rules', label: '匹配规则', elements: [rulesBox], read: readRules,
      valid: value => {
        if (!Array.isArray(value)) return false;
        try {
          return parseDeformationSettings({ ...DEFAULT_DEFORMATION_SETTINGS, rules: value }).rules
            .every(rule => rule.selector !== 'id' || !rule.value.startsWith('runtime:'));
        } catch { return false; }
      },
      write: value => { rememberedDraft.rules = parseDeformationSettings({ ...DEFAULT_DEFORMATION_SETTINGS, rules: value }).rules; },
    },
    controlSetting('target-search', '筛选对象', targetSearch),
  ], () => { reconcile(); renderTargets(); });
  return () => {
    rememberedSettings.dispose();
    offView(); offMap(); offTargets(); unmountTransitionControl(); lease?.release(); registration.unregister();
    context.services.delete(DUNGEON_VISUAL_DEFORMATION_SERVICE_KEY); panel.root.remove();
  };
};
