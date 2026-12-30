import type { LabContext } from '../../../kit/labKit.types.ts';
import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { PAGE_SIZE } from './inventoryPage.ts';
import { createLabField, createLabSwitch } from '@/labs/kit';

export function mountPartyInventoryPanel(context: LabContext, syncVisibility: (visible: boolean) => void, replaceInventory: (size: number) => void) {
  const panel = context.ui.addPanel('party-inventory', '玩家队伍仓库', { category: 'modules' });
  const visible = createLabSwitch('显示仓库 UI', true);
  const size = document.createElement('input');
  size.type = 'number';
  size.min = '0';
  size.max = '1000';
  size.step = '1';
  size.required = true;
  size.value = '23';
  size.setAttribute('aria-label', '测试物品种类数');
  const generate = document.createElement('button');
  generate.type = 'button';
  generate.textContent = '生成并替换库存';
  const summary = document.createElement('small');
  summary.setAttribute('role', 'status');
  const selection = document.createElement('output');
  selection.style.overflowWrap = 'anywhere';
  panel.content.append(
    visible.row,
    createLabField('选中物品键', selection),
    createLabField('测试物品种类数', size),
    generate,
    summary,
  );
  selection.value = '无';
  function generateInventory() {
    if (size.reportValidity()) replaceInventory(size.valueAsNumber);
  }
  generate.addEventListener('click', generateInventory);
  const visibility = bindOverlayVisibility(
    context,
    'party-inventory',
    '显示仓库 UI',
    visible.input,
    () => syncVisibility(visible.input.checked),
  );
  return {
    get visible() { return visible.input.checked; },
    select(key: string) { selection.value = key || '无'; },
    updateSummary(count: number) {
      summary.textContent = '当前 ' + count + ' 种 · 每屏 ' + PAGE_SIZE + ' 格 · 输入 0 清空';
    },
    dispose() {
      visibility.dispose();
      generate.removeEventListener('click', generateInventory);
      panel.root.remove();
    },
  };
}
