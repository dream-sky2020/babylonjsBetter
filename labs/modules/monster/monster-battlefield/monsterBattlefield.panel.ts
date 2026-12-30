import type { LabContext } from '../../../kit/labKit.types.ts';
import { monsterBattlefieldCommand, monsterSelectionCommand } from '../monsterVisual.protocol';
import { createMonsterPanel } from '../monsterModuleUi';

export function createMonsterBattlefieldPanel(context: LabContext, panel: ReturnType<typeof createMonsterPanel>, lastId: () => string, selectedId: () => string) {
  const instance = panel.select('当前怪物', 'instance'), spawn = panel.select('新增怪物外观', 'spawn-config');
  instance.addEventListener('change', () => void panel.run(() => context.communication.request(monsterSelectionCommand, { selectedId: instance.value })));
  panel.button('添加怪物', 'add', async () => {
    await context.communication.request(monsterBattlefieldCommand, { kind: 'add', configKey: spawn.value });
    await context.communication.request(monsterSelectionCommand, { selectedId: lastId() });
  });
  const remove = panel.button('移除当前怪物', 'remove', () => context.communication.request(monsterBattlefieldCommand, { kind: 'remove', monsterId: selectedId() }));
  const row = panel.number('所在行', 'row', 0, 100, 1), column = panel.number('所在列', 'column', 0, 31, 1), size = panel.number('占用列数', 'size', 1, 32, 1);
  const centered = panel.toggle('整行居中', 'centered');
  const position = panel.button('直接应用位置', 'position', () => context.communication.request(monsterBattlefieldCommand, { kind: 'patch', monsterId: selectedId(),
    row: Number(row.value), column: Number(column.value), size: Number(size.value), centered: centered.checked }));
  return {
    instance, spawn, row, column, size,
    centered, remove, position,
  };
}
