import { createMonsterVisualObjectsPanel, createMonsterInspector, appendDocumentControls } from './monsterVisualObjects.panel';
import type { LabModule, LabStateJsonValue } from '@/labs/kit';
import type { LabObjectHistory, LabObjectRegistration } from '@/labs/kit/objects/LabObjects';
import { requestMonsterLibrary, MONSTER_CONFIG_API_PATH, MONSTER_STRIPE_PRESET_API_PATH, STRIPE_PRESET_API_PATH } from '@/core/monster/api/monsterApi';
import { normalizeMonsterConfigLibrary, normalizeMonsterStripePresetLibrary, normalizeStripePresetLibrary } from '@/core/monster/config/monsterConfig';
import type { MonsterVisualResources } from '@/core/monster/visual/monsterVisual.types';
import { fillMonsterSelect } from '../monsterModuleUi';
import { MonsterVisualObjects } from './MonsterVisualObjects';
import { MONSTER_VISUAL_OBJECTS } from './monsterVisualObjects.service';
import { MonsterVisualObjectsDraft, createMonsterVisualObject, emptyMonsterVisualDocument, validateMonsterVisualDocument } from './monsterVisualObjects.model';

const STORAGE_KEY = 'monster-visual-objects.document.v1';

export const setupMonsterVisualObjectsSystem: LabModule['setup'] = context => {
  const storageKey = location.pathname.endsWith('/monster-visual-lab/index.html') ? STORAGE_KEY : `${STORAGE_KEY}:${location.pathname}`;
  const {
    panel, source
  } = createMonsterVisualObjectsPanel(context);
  let preferredSource = '';
  let resources: MonsterVisualResources | null = null, binding: MonsterVisualObjects | null = null, registration: LabObjectRegistration | undefined;
  let activeId: string | null = null, disposed = false, restored = false, time = 0;
  const inspectors = new Set<() => void>();
  context.services.set(MONSTER_VISUAL_OBJECTS, {
    selected() {
      const record = context.objects?.getSelected();
      if (record?.ownerId !== 'monster-visual-objects') return null;
      const object = draft.value.objects.find(item => item.id === record.id.split('/')[0]);
      return object ? { id: object.id, name: object.name } : null;
    },
    target: id => binding?.target(id) ?? null,
    subscribe: listener => context.objects?.subscribe(listener) ?? (() => {}),
    refresh: () => registration?.refresh(),
  });
  const draft = new MonsterVisualObjectsDraft(emptyMonsterVisualDocument(), () => {
    if (disposed) return;
    binding?.sync(); registration?.refresh(); state.markChanged(); render(); for (const refresh of inspectors) refresh();
  });
  const history: LabObjectHistory = { label: '怪物视觉对象文档', canUndo: () => draft.history.canUndo, canRedo: () => draft.history.canRedo, dirty: () => draft.dirty,
    undo: () => draft.history.undo(), redo: () => draft.history.redo(), saveLabel: '保存到本机',
    save() { localStorage.setItem(storageKey, JSON.stringify(draft.value)); draft.markSaved(); },
  };
  const state = context.labState.registerReference({ moduleId: 'monster-visual-objects', key: 'document', version: 1, value: draft,
    inspect: value => structuredClone(value.value) as unknown as LabStateJsonValue,
    save: { serialize: value => structuredClone(value.value) as unknown as LabStateJsonValue,
      validate(value, version) { if (version !== 1) throw new Error('怪物视觉文档版本无效。'); return validateMonsterVisualDocument(value) as unknown as LabStateJsonValue; },
      restore(value, saved) { restored = true; value.replace(saved); },
    },
  });
  const selected = () => draft.value.objects.find(object => object.id === activeId);
  const add = panel.button('创建怪物对象', 'object-add', () => {
    const config = resources?.configs[source.value]; if (!config) throw new Error('请先选择可用外观。');
    const object = createMonsterVisualObject(source.value, config, crypto.randomUUID());
    draft.history.set({ ...draft.value, objects: [...draft.value.objects, object] }); activeId = object.id; registration?.select(object.id); render();
  });
  const duplicate = panel.button('复制选中怪物', 'object-duplicate', () => {
    const current = selected(); if (!current) return;
    const object = structuredClone(current); object.id = crypto.randomUUID(); object.name += ' 副本'; object.transform.position.x += 3;
    draft.history.set({ ...draft.value, objects: [...draft.value.objects, object] }); activeId = object.id; registration?.select(object.id); render();
  });
  const remove = panel.button('删除选中怪物', 'object-remove', () => {
    if (!selected()) return;
    draft.history.set({ ...draft.value, objects: draft.value.objects.filter(object => object.id !== activeId) }); activeId = null; render();
  });
  const undo = panel.button('撤销对象修改', 'object-undo', history.undo), redo = panel.button('重做对象修改', 'object-redo', history.redo);
  const save = panel.button('保存到本机', 'object-save', history.save!);
  appendDocumentControls(panel, draft, document => {
    if (disposed) return;
    draft.history.set(document);
    registration?.select(document.objects[0]?.id ?? null);
  });
  const render = () => {
    source.disabled = add.disabled = !resources;
    duplicate.disabled = remove.disabled = !selected();
    undo.disabled = !history.canUndo(); redo.disabled = !history.canRedo(); save.disabled = !draft.dirty;
    panel.status.textContent = `${draft.value.objects.length} 个怪物视觉对象 · ${draft.dirty ? '有未保存修改' : '已保存到本机或初始状态'}`;
  };
  const mountInspector = createMonsterInspector(panel, draft, () => resources!, inspectors,
    id => { activeId = id; render(); },
    id => { if (activeId === id) activeId = null; render(); },
  );
  const stop = context.scheduler.register({ id: 'monster-visual-objects-time', phase: 'presentation', order: 200, description: '怪物视觉材质时间',
    run(dt) { if (!context.scheduler.isPaused) { time += dt; binding?.update(time); } } });
  render();
  const rememberedSettings = panel.remember([panel.setting(source, {
    read: () => source.value || preferredSource,
    valid: value => typeof value === 'string' && value.length <= 256,
    write: value => {
      preferredSource = String(value);
      if (source.options.length) source.selectedIndex = Math.max(0, [...source.options].findIndex(option => option.value === preferredSource));
    },
  })], () => {});
  return {
    async start() {
      const [configs, monsterStripes, stripes] = await Promise.all([requestMonsterLibrary(MONSTER_CONFIG_API_PATH), requestMonsterLibrary(MONSTER_STRIPE_PRESET_API_PATH), requestMonsterLibrary(STRIPE_PRESET_API_PATH)]);
      if (disposed) return;
      resources = { configs: normalizeMonsterConfigLibrary(configs), monsterStripes: normalizeMonsterStripePresetLibrary(monsterStripes), stripes: normalizeStripePresetLibrary(stripes) };
      const entries = Object.entries(resources.configs); if (!entries.length) throw new Error('没有可用的怪物视觉资源。');
      fillMonsterSelect(source, entries.map(([key, value]) => [key, value.name]), preferredSource || entries[0]![0]);
      let warning = '';
      if (!restored) {
        try { const saved = localStorage.getItem(storageKey); if (saved) { draft.replace(JSON.parse(saved), true); restored = true; } }
        catch (error) { warning = `本机文档读取失败：${error instanceof Error ? error.message : String(error)}`; }
        if (!restored) draft.replace({ ...emptyMonsterVisualDocument(), objects: [createMonsterVisualObject(entries[0]![0], entries[0]![1], crypto.randomUUID())] }, true);
      }
      binding = new MonsterVisualObjects(context.scene, draft, resources, history, mountInspector); binding.sync();
      registration = context.objects?.register({ id: 'monster-visual-objects', label: '怪物视觉对象', objects: binding.objects, roots: binding.roots,
        onSelect(id) { activeId = id?.split('/')[0] ?? null; render(); } });
      registration?.select(draft.value.objects[0]?.id ?? null); render();
      panel.root.dataset.monsterReady = 'true'; if (warning) { panel.status.textContent = warning; panel.status.dataset.error = 'true'; }
    },
    dispose() { rememberedSettings.dispose(); disposed = true; stop(); registration?.dispose(); binding?.dispose(); state.unregister(); inspectors.clear(); panel.root.remove(); },
  };
};
