import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterDistanceStripesPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-distance-stripes', '怪物距离条纹规则');
  const enabled = panel.toggle('启用按行距离条纹', 'distance-enabled'), preset = panel.select('规则预设', 'distance-preset');
  const list = document.createElement('div'); panel.append(list);
  return {
    enabled, preset, list, panel,
  };
}
