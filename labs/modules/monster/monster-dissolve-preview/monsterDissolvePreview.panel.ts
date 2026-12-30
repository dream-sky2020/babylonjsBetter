import { createLabField } from '@/labs/kit';
import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterDissolvePreviewPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-dissolve-preview', '怪物消散测试');
  const selected = document.createElement('strong'); selected.dataset.monsterDissolveSelected = ''; panel.append(selected);
  const presets = panel.select('消散效果', 'dissolve-preset');
  function bindActions(actions: { play(): void; restore(): void; restoreAll(): void; scrub(value: number): void }) {
    const play = panel.button('对选中怪物播放', 'dissolve-play', actions.play);
    const restore = panel.button('恢复选中怪物', 'dissolve-reset', actions.restore);
    const restoreAll = panel.button('恢复全部测试对象', 'dissolve-reset-all', actions.restoreAll);
    const progress = document.createElement('input'); progress.type = 'range'; progress.min = '0'; progress.max = '1'; progress.step = '.001'; progress.value = '0'; progress.dataset.monsterControl = 'dissolve-progress'; panel.append(createLabField('预览进度', progress));
    progress.addEventListener('input', () => void panel.run(() => actions.scrub(progress.valueAsNumber)));
    const progressNumber = document.createElement('input'); progressNumber.type = 'number'; progressNumber.min = '0'; progressNumber.max = '100'; progressNumber.step = '0.1'; progressNumber.dataset.monsterControl = 'dissolve-progress-number'; panel.append(createLabField('消散进度（%）', progressNumber));
    progressNumber.addEventListener('change', () => void panel.run(() => actions.scrub(progressNumber.valueAsNumber / 100)));
    const note = document.createElement('small'); note.textContent = '复用独立怪物消散 Lab 的预设和粒子。底部两层根据消散预设渐隐。恢复后回到对象原有显隐。测试进度不写入对象文档。'; panel.append(note);
    return { play, restore, restoreAll, progress, progressNumber };
  }
  return {
    bindActions,
    panel, presets, selected,
  };
}
