import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabField, createLabStatus } from '@/labs/kit';

export function createMessageBarPanel(context: LabContext, initialPreset: string) {
  const panel = context.ui.addPanel('message-bar', '消息栏');
  const preset = document.createElement('select');
  preset.add(new Option(initialPreset, initialPreset));
  preset.disabled = true;
  const status = createLabStatus('正在读取消息栏 UI 预设……');
  const testText = document.createElement('textarea');
  testText.rows = 2;
  testText.placeholder = '输入要显示的消息';
  const testButton = document.createElement('button');
  testButton.type = 'button';
  testButton.textContent = '测试消息';
  testButton.disabled = true;
  testText.addEventListener('input', () => { testButton.disabled = !testText.value.trim(); });
  panel.content.append(createLabField('UI 预设', preset), status, createLabField('测试文本', testText), testButton);
  const report = (text: string, error = false) => {
    status.textContent = text;
    status.dataset.error = String(error);
  };
  return {
    report, preset, testButton, testText, panel,
  };
}
