import type { LabContext } from '../../../kit/labKit.types.ts';
import { monsterBattlefieldCommand } from '../monsterVisual.protocol';
import { createMonsterPanel, fillMonsterSelect } from '../monsterModuleUi';

export function createMonsterVisualPanel(context: LabContext, selectedId: () => string) {
  const panel = createMonsterPanel(context, 'monster-visual', '怪物外观与显示');
  const config = panel.select('当前实例外观', 'config'), stripe = panel.select('条纹预设', 'stripe');
  const patch = (data: { configKey?: string; stripeKey?: string; display?: import('../monsterBattlefield.model').MonsterDisplayOverrides | null }) =>
    context.communication.request(monsterBattlefieldCommand, { kind: 'patch', monsterId: selectedId(), ...data });
  config.addEventListener('change', () => void panel.run(() => patch({ configKey: config.value })));
  stripe.addEventListener('change', () => void panel.run(() => patch({ stripeKey: stripe.value })));
  const scale = panel.number('怪物大小', 'scale', 1, 10000, 1), sceneScale = panel.number('3D 场景倍率', 'scene-scale', .01, 100, .1);
  const height = panel.number('高度 Y', 'height', -1000, 1000, .1), offset = panel.number('水平偏移 X', 'offset-x', -1000, 1000, .1);
  const facing = panel.select('精灵面向轴', 'facing'); fillMonsterSelect(facing, [['+Z', '+Z'], ['-Z', '-Z']], '+Z');
  const apply = panel.button('应用实例显示参数', 'display', () => patch({ display: { scaleSize: Number(scale.value), scene3dScale: Number(sceneScale.value), scene3dHeight: Number(height.value), scene3dOffsetX: Number(offset.value), spriteFacingAxis: facing.value as '+Z' | '-Z' } }));
  const restore = panel.button('恢复实例预设参数', 'restore-display', () => patch({ display: null }));
  const boxes = panel.toggle('显示图层包围盒', 'boxes'), paused = panel.toggle('暂停全部怪物表现（相机可操作）', 'paused');

  const link = document.createElement('a'); link.href = '../../standalone/monster-3d-visual-lab/index.html'; link.textContent = '打开外观配置编辑器'; panel.append(link);
  return {
    config, stripe, apply, restore, scale,
    sceneScale, height, offset, facing, boxes,
    paused, panel,
  };
}
