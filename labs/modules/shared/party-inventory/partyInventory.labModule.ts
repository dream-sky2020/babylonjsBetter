import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import { inventoryPage, PAGE_SIZE, VISIBLE_ROWS } from './inventoryPage.ts';
import { createLabField, createLabSwitch, type LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

export const partyInventoryLabModule: LabModule = {
  id: 'party-inventory',
  dependencies: ['ui-runtime', ATTRIBUTE_DEFINITIONS.key, PARTY_DATA_MEMORY.key, ITEM_DEFINITIONS.key],
  setup(context) {
    const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
    const definitions = context.memory.acquire(ITEM_DEFINITIONS);
    const party = context.memory.acquire(PARTY_DATA_MEMORY);
    const ui = context.services.get(LAB_UI_RUNTIME);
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
    panel.content.append(visible.row, createLabField('选中物品键', selection), createLabField('测试物品种类数', size), generate, summary);
    let overlay: LabUiOverlay | undefined;
    let disposed = false;
    let firstRow = 0;
    let selectedItemKey = '';
    function bindings() {
      const current = inventoryPage(party.current.sharedInventory, firstRow, selectedItemKey, definitions.current, rules.current);
      firstRow = current.firstRow;
      selection.value = selectedItemKey || '无';
      return current.bindings;
    }
    function updateSummary() {
      summary.textContent = '当前 ' + Object.keys(party.current.sharedInventory).length + ' 种 · 每屏 ' + PAGE_SIZE + ' 格 · 输入 0 清空';
    }
    updateSummary();
    let inventory = party.current.sharedInventory;
    function refresh() {
      if (inventory === party.current.sharedInventory) return;
      inventory = party.current.sharedInventory;
      firstRow = 0;
      if (!Object.hasOwn(inventory, selectedItemKey)) selectedItemKey = '';
      updateSummary();
      overlay?.update(bindings());
    }
    const unsubscribe = context.labState.subscribe(refresh);
    function generateInventory() {
      if (!size.reportValidity()) return;
      const sharedInventory: Record<string, number> = {};
      for (let i = 1; i <= size.valueAsNumber; i++) {
        sharedInventory['test_item_' + String(i).padStart(3, '0')] = i;
      }
      party.replace({ ...party.current, sharedInventory });
      refresh();
    }
    generate.addEventListener('click', generateInventory);
    function moveRows(delta: number) {
      firstRow += delta;
      overlay?.update(bindings());
    }
    const steps: Record<string, number> = {
      KeyA: -VISIBLE_ROWS, ArrowLeft: -VISIBLE_ROWS,
      KeyD: VISIBLE_ROWS, ArrowRight: VISIBLE_ROWS,
      KeyW: -1, ArrowUp: -1,
      KeyS: 1, ArrowDown: 1,
    };
    const keyboard = context.keyboard.register({
      id: 'party-inventory', label: '玩家队伍仓库', enabled: false,
      keys: Object.keys(steps), allowWhenEditing: false, preventDefault: true, intercept: true,
      onKeyDown(event) {
        if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !overlay) return 'ignored';
        moveRows(steps[event.code]);
        return 'handled';
      },
    });
    function syncVisibility() {
      keyboard.setEnabled(!!overlay && visible.input.checked);
      if (visible.input.checked) overlay?.show();
      else overlay?.hide();
    }
    const visibility = bindOverlayVisibility(context, 'party-inventory', '显示仓库 UI', visible.input, syncVisibility);
    return {
      async start() {
        const layer = await ui.open({
          id: 'party-inventory', presetKey: 'party_inventory', inputMode: 'passthrough', context: bindings(),
          onAction(action, _value, item) {
            switch (action) {
              case 'inventory.select':
                if (item?.listId !== 'items' || typeof item.key !== 'string' || !Object.hasOwn(inventory, item.key)) return;
                selectedItemKey = item.key;
                break;
              case 'inventory.row-up': return moveRows(-1);
              case 'inventory.row-down': return moveRows(1);
              default: return;
            }
            overlay?.update(bindings());
          },
        });
        if (disposed) return layer.dispose();
        overlay = layer;
        layer.update(bindings());
        syncVisibility();
      },
      dispose() {
        disposed = true;
        visibility.dispose();
        keyboard.dispose();
        unsubscribe();
        generate.removeEventListener('click', generateInventory);
        overlay?.dispose();
        panel.root.remove();
      },
    };
  },
};
