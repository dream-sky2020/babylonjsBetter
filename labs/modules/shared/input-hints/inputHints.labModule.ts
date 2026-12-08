import {
  INPUT_HINTS_BINDING, INPUT_HINTS_LABEL_ALIGNMENT_BINDING, INPUT_HINTS_PLAIN_BINDING, INPUT_HINT_LABEL_ALIGNMENTS,
} from '@/core/ui/inputHints';
import { controlSetting, createLabField, createLabStatus, createLabSwitch, type LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';
import { collectInputHintRows } from './inputHintRows';

export const inputHintsLabModule: LabModule = {
  id: 'input-hints',
  dependencies: ['ui-runtime'],
  setup(context) {
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel('input-hints', '操作提示');
    const visible = createLabSwitch('显示操作提示', true);
    const plain = createLabSwitch('仅显示文字和图标', false);
    const labelAlignment = document.createElement('select');
    for (const { value, label } of INPUT_HINT_LABEL_ALIGNMENTS) labelAlignment.add(new Option(label, value));
    labelAlignment.value = 'center';
    const status = createLabStatus('正在加载操作提示…');
    panel.content.append(visible.row, plain.row, createLabField('文字垂直对齐', labelAlignment), status);

    let overlay: LabUiOverlay | undefined;
    let serialized = '';
    let appliedPlain: boolean | undefined;
    let appliedLabelAlignment: string | undefined;
    let frame = 0;
    let disposed = false;
    const update = () => {
      if (!overlay || !visible.input.checked) return;
      const rows = collectInputHintRows(context.keyboard, context.actions);
      const next = JSON.stringify(rows);
      const plainMode = plain.input.checked;
      const alignment = labelAlignment.value;
      if (next !== serialized || plainMode !== appliedPlain || alignment !== appliedLabelAlignment) {
        serialized = next;
        appliedPlain = plainMode;
        appliedLabelAlignment = alignment;
        overlay.update({
          [INPUT_HINTS_BINDING]: next,
          [INPUT_HINTS_PLAIN_BINDING]: Number(plainMode),
          [INPUT_HINTS_LABEL_ALIGNMENT_BINDING]: alignment,
        });
      }
      status.textContent = rows.length ? `当前显示 ${rows.length} 项键盘操作。` : '当前没有可显示的操作。';
    };
    const requestUpdate = () => {
      if (!overlay || frame || !visible.input.checked) return;
      frame = requestAnimationFrame(() => { frame = 0; update(); });
    };
    const syncVisibility = () => {
      if (!overlay) return;
      if (visible.input.checked) { update(); overlay.show(); }
      else { overlay.hide(); status.textContent = '操作提示已隐藏。'; }
    };
    visible.input.addEventListener('change', syncVisibility);
    plain.input.addEventListener('change', update);
    labelAlignment.addEventListener('change', update);
    const settings = context.ui.registerSettings('input-hints', [
      controlSetting('visible', '显示操作提示', visible.input),
      controlSetting('plain', '仅显示文字和图标', plain.input),
      controlSetting('label-alignment', '文字垂直对齐', labelAlignment),
    ], syncVisibility);
    const offKeys = context.keyboard.subscribe(requestUpdate);
    const offActions = context.actions.subscribe(requestUpdate);
    return {
      async start() {
        try {
          const layer = await ui.open({ id: 'input-hints', presetKey: 'input_hints_default', displayMode: 'viewport',
            inputMode: 'passthrough', context: { [INPUT_HINTS_BINDING]: '[]' } });
          if (disposed) { layer.dispose(); return; }
          overlay = layer;
          syncVisibility();
        } catch (error) {
          if (!disposed) {
            status.textContent = `无法加载操作提示 UI：${error instanceof Error ? error.message : String(error)}`;
            status.dataset.error = 'true';
          }
        }
      },
      dispose() {
        disposed = true;
        if (frame) cancelAnimationFrame(frame);
        offKeys(); offActions();
        visible.input.removeEventListener('change', syncVisibility);
        plain.input.removeEventListener('change', update);
        labelAlignment.removeEventListener('change', update);
        settings.dispose();
        overlay?.dispose();
        panel.root.remove();
      },
    };
  },
};
