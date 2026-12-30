import type { LabContext } from '../../../kit/labKit.types.ts';
import { INPUT_HINT_LABEL_ALIGNMENTS } from '@/core/ui/inputHints';
import { createLabField, createLabStatus, createLabSwitch } from '@/labs/kit';

export function createInputHintsPanel(context: LabContext) {
  const panel = context.ui.addPanel('input-hints', '操作提示');
  const visible = createLabSwitch('显示操作提示', true);
  const plain = createLabSwitch('仅显示文字和图标', false);
  const labelAlignment = document.createElement('select');
  for (const { value, label } of INPUT_HINT_LABEL_ALIGNMENTS) labelAlignment.add(new Option(label, value));
  labelAlignment.value = 'center';
  const status = createLabStatus('正在加载操作提示…');
  panel.content.append(visible.row, plain.row, createLabField('文字垂直对齐', labelAlignment), status);
  return {
    visible, plain, labelAlignment, status, panel,
  };
}
