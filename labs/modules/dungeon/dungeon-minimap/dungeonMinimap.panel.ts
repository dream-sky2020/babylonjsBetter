import type { LabContext } from '../../../kit/labKit.types.ts';
import { DUNGEON_MINIMAP_SCALE_PERCENT } from '@/core/dungeon-minimap/dungeonMinimap';
import { DUNGEON_MINIMAP_OFFSET_LIMIT } from '@/core/dungeon-minimap/dungeonMinimapPlacement';
import { createLabField, createLabStatus, createLabSwitch } from '@/labs/kit';

function createOffsetInput(direction: string) {
  const input = document.createElement('input');
  input.type = 'number';
  input.min = String(-DUNGEON_MINIMAP_OFFSET_LIMIT);
  input.max = String(DUNGEON_MINIMAP_OFFSET_LIMIT);
  input.value = '0';
  input.title = direction;
  return input;
}

export function createDungeonMinimapPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-minimap', '地牢小地图');
  const visibility = createLabSwitch('显示小地图', true);
  const imageOnly = createLabSwitch('仅显示图像', false);
  const centered = createLabSwitch('居中显示', false);
  const flipHorizontal = createLabSwitch('水平反转', false);
  const flipVertical = createLabSwitch('垂直反转', false);
  const offsetX = createOffsetInput('正数向右，负数向左');
  const offsetY = createOffsetInput('正数向下，负数向上');
  const scale = document.createElement('input');
  const { min, max, normal } = DUNGEON_MINIMAP_SCALE_PERCENT;
  scale.type = 'number'; scale.min = String(min); scale.max = String(max); scale.value = String(normal);
  const status = createLabStatus('尚未加载地图。');
  panel.content.append(visibility.row, createLabField('显示比例（%）', scale), imageOnly.row,
    flipHorizontal.row, flipVertical.row, centered.row,
    createLabField('横向偏移（px）', offsetX), createLabField('纵向偏移（px）', offsetY), status);
  return {
    min, max, visibility, flipHorizontal, flipVertical,
    scale, normal, imageOnly, centered, offsetX,
    offsetY, status, panel,
  };
}
