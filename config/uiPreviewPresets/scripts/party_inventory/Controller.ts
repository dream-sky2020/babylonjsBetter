import { UIScript, Input, State, Expose, Action, Watch, UIEmitter, UIEvent } from '@/core/ui-script';
import type { AttributeDefinitions } from '@/labs/modules/shared/attribute-definitions/attributeDefinitions';
import type { ItemDefinitions } from '@/labs/modules/shared/item-definitions/itemDefinitions';
import { inventoryPage } from '@/labs/modules/shared/party-inventory/inventoryPage';

export default class PartyInventory extends UIScript {
  @Input() inventory: Record<string, number> = {};
  @Input() definitions!: ItemDefinitions;
  @Input() rules!: AttributeDefinitions;
  @State() firstRow = 0;
  @State() selectedItemKey = '';
  @UIEvent() selectionChanged = new UIEmitter<string>();
  @Watch('inventory') refresh() {
    this.firstRow = 0;
    if (!Object.hasOwn(this.inventory, this.selectedItemKey)) this.selectedItemKey = '';
  }
  @Watch('selectedItemKey') notify() {
    this.selectionChanged.emit(this.selectedItemKey);
  }
  @Action() @Expose() select(id: string) {
    if (typeof id === 'string' && Object.hasOwn(this.inventory, id)) this.selectedItemKey = id;
  }
  @Expose() moveRows(delta: number) {
    this.firstRow += delta;
  }
  @Action({ alias: 'row-up' }) previous() {
    this.moveRows(-1);
  }
  @Action({ alias: 'row-down' }) next() {
    this.moveRows(1);
  }
  bindings() {
    const current = inventoryPage(
      this.inventory,
      this.firstRow,
      this.selectedItemKey,
      this.definitions,
      this.rules,
    );
    this.firstRow = current.firstRow;
    return current.bindings;
  }
}
