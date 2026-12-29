import { UIPreviewScript, Action } from '@/core/ui-script';
import type PartyInventory from './Controller.ts';
import items from '@/core/combat/test-items.toml?raw';
import attributes from '@/core/combat/test-attributes.toml?raw';
import { parseAttributeDefinitions } from '@/labs/modules/shared/attribute-definitions/attributeDefinitions';
import { parseItemDefinitions } from '@/labs/modules/shared/item-definitions/itemDefinitions';

export default class InventoryPreview extends UIPreviewScript<PartyInventory> {
  onPrepare() {
    this.provideInputs({ definitions: parseItemDefinitions(items), rules: parseAttributeDefinitions(attributes) });
    this.restore();
  }
  @Action({ label: '生成样例库存' }) restore() {
    this.target.inventory = {
      ironSword: 1,
      powerRing: 2,
      ...Object.fromEntries(
        Array.from({ length: 21 }, (_, i) => ['test_item_' + String(i + 1).padStart(3, '0'), i + 1]),
      ),
    };
  }
  @Action({ label: '清空库存' }) clear() {
    this.target.inventory = {};
  }
}
