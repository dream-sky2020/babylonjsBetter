import type { LabContext } from '../../../kit/labKit.types.ts';
import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import { VISIBLE_ROWS } from './inventoryPage.ts';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

import { mountPartyInventoryPanel } from './partyInventory.panel';

export function createPartyInventorySystem(context: LabContext) {
  const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
  const definitions = context.memory.acquire(ITEM_DEFINITIONS);
  const party = context.memory.acquire(PARTY_DATA_MEMORY);
  const ui = context.services.get(LAB_UI_RUNTIME);
  let overlay: LabUiOverlay | undefined;
  let disposed = false;
  const inputs = () => ({
    inventory: party.current.sharedInventory,
    definitions: definitions.current,
    rules: rules.current,
  });

  let inventory = party.current.sharedInventory;
  function refresh() {
    if (inventory === party.current.sharedInventory) return;
    inventory = party.current.sharedInventory;
    panel.updateSummary(Object.keys(inventory).length);
    overlay?.setInputs(inputs());
  }
  const unsubscribe = context.labState.subscribe(refresh);
  function generateInventory(size: number) {
    const sharedInventory: Record<string, number> = {};
    for (let i = 1; i <= size; i++) {
      sharedInventory['test_item_' + String(i).padStart(3, '0')] = i;
    }
    party.replace({ ...party.current, sharedInventory });
    refresh();
  }
  const steps: Record<string, number> = {
    KeyA: -VISIBLE_ROWS,
    ArrowLeft: -VISIBLE_ROWS,
    KeyD: VISIBLE_ROWS,
    ArrowRight: VISIBLE_ROWS,
    KeyW: -1,
    ArrowUp: -1,
    KeyS: 1,
    ArrowDown: 1,
  };
  const keyboard = context.keyboard.register({
    id: 'party-inventory',
    label: '玩家队伍仓库',
    enabled: false,
    keys: Object.keys(steps),
    allowWhenEditing: false,
    preventDefault: true,
    intercept: true,
    onKeyDown(event) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !overlay) return 'ignored';
      overlay.call('inventory.moveRows', steps[event.code]);
      return 'handled';
    },
  });
  function syncVisibility(show: boolean) {
    keyboard.setEnabled(!!overlay && show);
    if (show) overlay?.show();
    else overlay?.hide();
  }
  const panel = mountPartyInventoryPanel(context, syncVisibility, generateInventory);
  panel.updateSummary(Object.keys(inventory).length);
  return {
    async start() {
      const layer = await ui.open({
        id: 'party-inventory',
        presetKey: 'party_inventory',
        inputMode: 'passthrough',
        inputs: inputs(),
      });
      if (disposed) return layer.dispose();
      overlay = layer;
      layer.on<string>('inventory.selectionChanged', (key) => {
        panel.select(key);
      });
      layer.setInputs(inputs());
      syncVisibility(panel.visible);
    },
    dispose() {
      disposed = true;
      panel.dispose();
      keyboard.dispose();
      unsubscribe();
      overlay?.dispose();
    },
  };
}
