import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterLayoutDebugPanel(context: LabContext) {
  const panel = createMonsterPanel(context, 'monster-layout-debug', '怪物布局辅助显示');
  const visible = panel.toggle('显示编队网格、占位与选择标记', 'layout-visible');
  return {
    visible, panel,
  };
}
