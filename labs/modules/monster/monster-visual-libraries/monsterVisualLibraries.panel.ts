import type { LabContext } from '../../../kit/labKit.types.ts';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterVisualLibrariesPanel(context: LabContext, reload: () => Promise<void>) {
  const panel = createMonsterPanel(context, 'monster-visual-libraries', '怪物外观资源');
  panel.button('重新读取外观与条纹', 'reload', reload);
  return {
    panel,
  };
}
