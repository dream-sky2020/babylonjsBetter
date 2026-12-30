import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabStatus } from '@/labs/kit';

export function createViewportLayersPanel(context: LabContext) {

  const panel = context.ui.addPanel('viewport-layers', 'Viewport 覆盖层');
  const openCanvas = document.createElement('button');
  openCanvas.type = 'button';
  openCanvas.textContent = '打开 Canvas 数据视图';
  const openHtml = document.createElement('button');
  openHtml.type = 'button';
  openHtml.textContent = '打开 HTML 数据视图';
  const closeAll = document.createElement('button');
  closeAll.type = 'button';
  closeAll.textContent = '返回 Babylon 场景';
  const status = createLabStatus('覆盖层关闭；Babylon 场景可交互。');
  panel.content.append(openCanvas, openHtml, closeAll, status);
  return {
    status, openCanvas, openHtml, closeAll,
  };
}
