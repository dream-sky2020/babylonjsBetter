import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabStatus } from '@/labs/kit';
import { visualRotationLabels, visualRotationModes } from '@/core/entity/components/visual-state.component';

export function createDungeonVisualObjectControlPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-visual-object-control', '地牢视觉对象控制');
  const target = document.createElement('select');
  const state = document.createElement('select');
  const group = document.createElement('select');
  const mode = document.createElement('select');
  mode.replaceChildren(...visualRotationModes.map(value => new Option(visualRotationLabels[value], value)));
  const applyButton = document.createElement('button');
  applyButton.type = 'button'; applyButton.textContent = '测试切换状态';
  const advanceButton = document.createElement('button');
  advanceButton.type = 'button'; advanceButton.textContent = '测试轮替';
  const status = createLabStatus('当前地图没有可切换的视觉对象。');
  panel.content.append(createLabField('视觉对象', target), createLabField('目标状态', state), applyButton,
    createLabField('轮替组', group), createLabField('轮替模式', mode), advanceButton, status);
  return {
    target, status, state, applyButton, group,
    mode, advanceButton, panel,
  };
}
