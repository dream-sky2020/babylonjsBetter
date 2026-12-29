import { UIScript, Input, State, Expose, Action } from '@/core/ui-script';
import type { UiItemScope } from '@/core/ui-document/uiRuntimeView';
export type PartyData = Readonly<{
  id: string;
  名称: string;
  characters: PartyCharacter[];
  sharedInventory: Record<string, number>;
}>;
import type { PartyCharacter } from '@/labs/modules/shared/party-data/partyCharacters';
import type { AttributeDefinitions } from '@/labs/modules/shared/attribute-definitions/attributeDefinitions';
import {
  itemName,
  itemDescription,
  type ItemDefinitions,
} from '@/labs/modules/shared/item-definitions/itemDefinitions';
import { equipItem, unequipItem } from '@/labs/modules/shared/party-equipment/equipItem';
import { equipmentStats } from '@/labs/modules/shared/party-equipment/equipmentStats';

const UNEQUIP = 0;
export default class PartyEquipment extends UIScript {
  @Input() party!: PartyData;
  @Input() definitions!: ItemDefinitions;
  @Input() rules!: AttributeDefinitions;
  @Input() replace!: (state: PartyData) => void;
  @State() selectedId = '';
  @State() slotId = '';
  @State() preview:
    | { listId: 'slots'; key: string }
    | { listId: 'equipment-candidates'; key: string | 0 }
    | undefined;

  @Expose() reset() {
    this.selectedId = '';
    this.slotId = '';
    this.preview = undefined;
  }
  private detailBindings(selected?: PartyCharacter) {
    const equipment = selected?.equipment ?? {};
    const slot = this.preview?.listId === 'slots' ? this.preview.key : this.slotId;
    const candidate = this.preview?.listId === 'equipment-candidates' ? this.preview.key : undefined;
    const key =
      typeof candidate === 'string' ? candidate : slot && Object.hasOwn(equipment, slot) ? equipment[slot] : '';
    const action = candidate === UNEQUIP ? 'unequip' : candidate === undefined ? 'inspect' : 'equip';
    const rows =
      selected && key
        ? equipmentStats(selected, this.party.sharedInventory, this.definitions, slot, key, action, this.rules)
        : [];
    return {
      'equipment.statRows': rows,
      'equipment.hasStats': rows.length > 0,
      'equipment.statsHint': key && !rows.length ? (action === 'inspect' ? '无属性加成' : '属性无变化') : '',
      'equipment.compareTitle': action === 'inspect' ? '' : action === 'unequip' ? '卸下前 → 后' : '装备前 → 后',
      'equipment.detailName': key ? itemName(this.definitions, key) : slot ? '〈无装备〉' : '请选择装备格',
      'equipment.detailDescription': key ? itemDescription(this.definitions, key) : '',
    };
  }

  bindings() {
    if (!this.party) return { 'equipment.characters': [], 'equipment.slots': [], 'equipment.candidates': [] };
    const { characters, sharedInventory } = this.party;
    const selected = characters.find((character) => character.id === this.selectedId) ?? characters[0];
    this.selectedId = selected?.id ?? '';
    const target = selected?.equipmentSlots.find((slot) => slot.id === this.slotId);
    if (!target) this.slotId = '';
    const equipment = selected?.equipment ?? {};
    const picker = !!target;
    const hasEquipment = picker && Object.hasOwn(equipment, this.slotId);
    const candidates: { id: string | number; label: string }[] =
      selected && target
        ? Object.entries(sharedInventory)
            .filter(([key]) => equipItem(selected, sharedInventory, this.definitions, this.slotId, key))
            .map(([id, count]) => ({
              id,
              label: (hasEquipment ? '更换为  ' : '装备  ') + itemName(this.definitions, id) + '  ×' + count,
            }))
        : [];
    if (selected && hasEquipment && unequipItem(selected, sharedInventory, this.slotId)) {
      candidates.unshift({ id: UNEQUIP, label: '卸下装备' });
    }
    if (
      this.preview?.listId === 'equipment-candidates' &&
      !candidates.some((candidate) => candidate.id === this.preview?.key)
    ) {
      this.preview = undefined;
    }
    return {
      'equipment.characters': characters.map(({ id, name }) => ({ id, name, selected: id === this.selectedId })),
      'equipment.character': selected?.name ?? '',
      ...this.detailBindings(selected),
      'equipment.slots':
        selected?.equipmentSlots.map((slot) => ({
          id: slot.id,
          name: slot.name,
          content: Object.hasOwn(equipment, slot.id)
            ? itemName(this.definitions, equipment[slot.id])
            : '〈无装备〉',
          fill: slot.id === this.slotId ? '#285d68' : '#1b2936',
        })) ?? [],
      'equipment.showEmpty': !selected?.equipmentSlots.length,
      'equipment.empty': !selected ? '队伍暂无角色' : selected.equipmentSlots.length ? '' : '该角色暂无装备格',
      'equipment.picker': picker,
      'equipment.pickerTitle': target ? '可装备物品 · ' + target.name : '',
      'equipment.candidates': candidates,
      'equipment.noCandidates': !candidates.length,
    };
  }

  onItemFocus(item?: UiItemScope) {
    let next: typeof this.preview;
    if (item?.listId === 'slots' && typeof item.key === 'string') next = { listId: 'slots', key: item.key };
    if (item?.listId === 'equipment-candidates' && (typeof item.key === 'string' || item.key === UNEQUIP))
      next = { listId: 'equipment-candidates', key: item.key };
    if (this.preview?.listId !== next?.listId || this.preview?.key !== next?.key) this.preview = next;
  }
  @Action() close() {
    this.slotId = '';
    this.preview = undefined;
  }
  @Action() @Expose() select(id: string) {
    if (!this.party.characters.some((c) => c.id === id)) return;
    this.selectedId = id;
    this.close();
  }
  @Action() @Expose() slot(id: string) {
    const actor = this.party.characters.find((c) => c.id === this.selectedId);
    if (!actor?.equipmentSlots.some((s) => s.id === id)) return;
    this.slotId = id;
    this.preview = undefined;
  }
  @Action() equip(key: string | number) {
    const state = this.party;
    const actor = state.characters.find((c) => c.id === this.selectedId);
    if (!actor) return;
    const result =
      key === UNEQUIP
        ? unequipItem(actor, state.sharedInventory, this.slotId)
        : typeof key === 'string'
          ? equipItem(actor, state.sharedInventory, this.definitions, this.slotId, key)
          : undefined;
    if (!result) return;
    this.close();
    this.replace({
      ...state,
      sharedInventory: result.inventory,
      characters: state.characters.map((c) => (c.id === actor.id ? result.character : c)),
    });
  }
}
