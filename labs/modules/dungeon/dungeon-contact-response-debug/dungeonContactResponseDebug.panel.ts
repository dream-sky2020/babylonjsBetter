import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabStatus, createLabSwitch } from '@/labs/kit';

export const labels = { push: '推动', swap: '换位', guide: '导向' };
export const iconKinds = ['push', 'swap'] as const;

export function createDungeonContactResponseDebugPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-contact-response-debug', '接触响应 Debug');
  const toggle = createLabSwitch('显示接触响应', false);
  toggle.input.dataset.contactResponseDebugToggle = '';
  const selection = document.createElement('select');
  selection.dataset.contactResponseEntity = '';
  const selectionRow = createLabField('查看实体', selection);
  const detail = createLabStatus('');
  detail.dataset.contactResponseDetails = '';
  detail.style.whiteSpace = 'pre-line';
  const status = createLabStatus('等待接触响应。');
  status.dataset.contactResponseAttempt = '';
  const legend = document.createElement('small');
  const icons = { push: new Image(16, 16), swap: new Image(16, 16) };
  for (const kind of iconKinds) {
    const icon = icons[kind];
    icon.alt = '';
    icon.hidden = true;
    icon.style.verticalAlign = 'middle';
    icon.addEventListener('load', () => { icon.hidden = false; }, { once: true });
    legend.append(icon, ' ', labels[kind], '　');
  }
  legend.append('导 · 导向。虚线是输入，实线是采用的格步，× 是被拒绝的落点。');
  panel.content.append(toggle.row, selectionRow, detail, legend, status);
  selectionRow.hidden = detail.hidden = legend.hidden = status.hidden = true;
  return {
    icons, status, selection, detail, toggle,
    selectionRow, legend, panel,
  };
}
