import { createLabField, createLabSwitch } from '@/labs/kit';
import { MONSTER_LAYER_KEYS } from '@/core/monster/config/monsterConfig';
import type { MonsterLayerKey } from '@/core/monster/types/monster.types';
import type { MonsterVisualResources } from '@/core/monster/visual/monsterVisual.types';
import { validateMonsterVisualDocument, type MonsterVisualObjectsDraft, MONSTER_LAYER_LABELS, type MonsterVisualObject } from './monsterVisualObjects.model';

import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel, fillMonsterSelect } from '../monsterModuleUi';

export function createMonsterVisualObjectsPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-visual-objects', '怪物视觉对象');
  const source = panel.select('创建使用的外观', 'object-source');
  return {
    panel, source,
  };
}

export function createMonsterInspector(
  panel: ReturnType<typeof createMonsterPanel>,
  draft: MonsterVisualObjectsDraft,
  getResources: () => MonsterVisualResources,
  inspectors: Set<() => void>,
  activate: (id: string) => void,
  deactivate: (id: string) => void,
) {
  const mountInspector = (id: string, layer?: MonsterLayerKey) => (element: HTMLElement) => {
    activate(id);
    const fields: Array<(object: MonsterVisualObject) => void> = [];
    const run = (work: () => void) => void panel.run(work);
    const heading = document.createElement('strong'); heading.textContent = layer ? `${MONSTER_LAYER_LABELS[layer]} · 视觉属性` : '怪物视觉属性'; element.append(heading);
    const text = (label: string, key: string, read: (object: MonsterVisualObject) => string, write: (object: MonsterVisualObject, value: string) => void) => {
      const input = document.createElement('input'); input.type = 'text'; input.dataset.monsterProperty = key;
      element.append(createLabField(label, input)); input.addEventListener('change', () => run(() => draft.update(id, object => write(object, input.value))));
      fields.push(object => { if (document.activeElement !== input) input.value = read(object); }); return input;
    };
    const select = (label: string, key: string, entries: Array<[string, string]>, read: (object: MonsterVisualObject) => string, write: (object: MonsterVisualObject, value: string) => void) => {
      const input = document.createElement('select'); input.dataset.monsterProperty = key;
      element.append(createLabField(label, input)); input.addEventListener('change', () => run(() => draft.update(id, object => write(object, input.value))));
      fields.push(object => { const value = read(object); fillMonsterSelect(input, entries.some(([key]) => key === value) ? entries : [...entries, [value, `${value}（文档值）`]], value); }); return input;
    };
    if (!layer) {
      text('对象名称', 'name', object => object.name, (object, value) => { object.name = value; });
      const visible = createLabSwitch('显示怪物对象'); visible.input.dataset.monsterProperty = 'visible'; element.append(visible.row);
      visible.input.addEventListener('change', () => run(() => draft.update(id, object => { object.visible = visible.input.checked; })));
      fields.push(object => { visible.input.checked = object.visible; });
      select('外观预设（应用到此对象）', 'config', Object.entries(getResources().configs).map(([key, value]) => [key, value.name]), object => object.configKey,
        (object, value) => { object.configKey = value; object.config = structuredClone(getResources().configs[value]!); });
      for (const [key, label, min, step] of [ ['scaleSize', '外观尺寸', 1, 1], ['scene3dScale', '外观倍率', .01, .1], ['scene3dHeight', '外观内部高度', -100000, .1], ['scene3dOffsetX', '外观内部水平偏移', -100000, .1] ] as const) {
        const input = document.createElement('input'); input.type = 'number'; input.min = String(min); input.step = String(step); input.dataset.monsterProperty = key;
        element.append(createLabField(label, input));
        input.addEventListener('change', () => run(() => { const value = Number(input.value); if (input.value === '' || !Number.isFinite(value) || value < min) throw new Error('视觉参数数值无效。'); draft.update(id, object => { object.config[key] = value; }); }));
        fields.push(object => { if (document.activeElement !== input) input.value = String(object.config[key]); });
      }
      select('精灵面向轴', 'facing', [['+Z', '+Z'], ['-Z', '-Z']], object => object.config.spriteFacingAxis, (object, value) => { object.config.spriteFacingAxis = value as '+Z' | '-Z'; });
      select('视觉条纹样式', 'stripe', [['', '原始精灵图'], ...Object.entries(getResources().monsterStripes).map(([key, value]): [string, string] => [key, value.name])],
        object => object.config.monsterStripePresetKey, (object, value) => { object.config.monsterStripePresetKey = value; });
    }
    for (const key of layer ? [layer] : MONSTER_LAYER_KEYS) {
      text(`${MONSTER_LAYER_LABELS[key]}图片`, `path-${key}`, object => object.config.layers[key].path, (object, value) => { object.config.layers[key].path = value.trim(); });
      const visible = createLabSwitch(`显示${MONSTER_LAYER_LABELS[key]}`); visible.input.dataset.monsterProperty = `visible-${key}`;
      element.append(visible.row); visible.input.addEventListener('change', () => run(() => draft.update(id, object => { object.layers[key].visible = visible.input.checked; })));
      fields.push(object => { visible.input.checked = object.layers[key].visible; });
    }
    const note = document.createElement('small'); note.textContent = layer ? '变换相对于怪物视觉空间；图片留空可移除此层精灵。' : '整体变换与外观内部参数分别保存。此处修改仅属于该对象。'; element.append(note);
    const refresh = () => { const object = draft.value.objects.find(item => item.id === id); if (object) fields.forEach(update => update(object)); };
    inspectors.add(refresh); refresh();
    return () => { inspectors.delete(refresh); element.replaceChildren(); deactivate(id); };
  };

  return mountInspector;
}

export function appendDocumentControls(
  panel: ReturnType<typeof createMonsterPanel>,
  draft: MonsterVisualObjectsDraft,
  apply: (document: ReturnType<typeof validateMonsterVisualDocument>) => void,
) {
  panel.button('导出对象 JSON', 'object-export', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft.value, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'monster-visual-objects.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const file = document.createElement('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true; panel.append(file);
  panel.button('导入对象 JSON', 'object-import', () => file.click());
  file.addEventListener('change', () => void panel.run(async () => {
    try { const selectedFile = file.files?.[0]; if (!selectedFile) return; const document = validateMonsterVisualDocument(JSON.parse(await selectedFile.text()));
      apply(document);
    } finally { file.value = ''; }
  }));
  const help = document.createElement('p'); help.textContent = '在左侧选择怪物或图层，右侧编辑变换与视觉属性。保存到本机可在刷新后恢复；JSON 可用于迁移对象。'; panel.append(help);
}
