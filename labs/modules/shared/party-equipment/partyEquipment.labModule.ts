import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import { itemDescription, itemName } from '../item-definitions/itemDefinitions.ts';
import { LAB_PARTY_DATA } from '../party-data/partyData.service.ts';
import { equipItem, unequipItem } from './equipItem.ts';
import { equipmentStats } from './equipmentStats.ts';
import type { PartyCharacter } from '../party-data/partyCharacters.ts';
import { createLabSwitch, type LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

// Inventory keys are strings. The list runtime keeps numeric action keys distinct.
const UNEQUIP = 0;

export const partyEquipmentLabModule: LabModule = {
  id: 'party-equipment',
  dependencies: ['ui-runtime', ATTRIBUTE_DEFINITIONS.key, PARTY_DATA_MEMORY.key, ITEM_DEFINITIONS.key],
  setup(context) {
    const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
    const party = context.memory.acquire(PARTY_DATA_MEMORY);
    const partyData = context.services.get(LAB_PARTY_DATA);
    const definitions = context.memory.acquire(ITEM_DEFINITIONS);
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel('party-equipment', '玩家队伍装备', { category: 'modules' });
    const visible = createLabSwitch('显示角色装备 UI', false);
    panel.content.append(visible.row);
    let overlay: LabUiOverlay | undefined;
    let disposed = false;
    let selectedId = '';
    let slotId = '';
    let preview: { listId: 'slots'; key: string } | { listId: 'equipment-candidates'; key: string | typeof UNEQUIP } | undefined;

    function detailBindings(selected?: PartyCharacter) {
      const equipment = selected?.equipment ?? {};
      const slot = preview?.listId === 'slots' ? preview.key : slotId;
      const candidate = preview?.listId === 'equipment-candidates' ? preview.key : undefined;
      const key = typeof candidate === 'string' ? candidate
        : slot && Object.hasOwn(equipment, slot) ? equipment[slot] : '';
      const action = candidate === UNEQUIP ? 'unequip' : candidate === undefined ? 'inspect' : 'equip';
      const rows = selected && key
        ? equipmentStats(selected, party.current.sharedInventory, definitions.current, slot, key, action, rules.current) : [];
      return {
        'equipment.statRows': rows,
        'equipment.hasStats': rows.length > 0,
        'equipment.statsHint': key && !rows.length ? (action === 'inspect' ? '无属性加成' : '属性无变化') : '',
        'equipment.compareTitle': action === 'inspect' ? '' : action === 'unequip' ? '卸下前 → 后' : '装备前 → 后',
        'equipment.detailName': key ? itemName(definitions.current, key) : slot ? '〈无装备〉' : '请选择装备格',
        'equipment.detailDescription': key ? itemDescription(definitions.current, key) : '',
      };
    }

    function bindings() {
      const { characters, sharedInventory } = party.current;
      const selected = characters.find(character => character.id === selectedId) ?? characters[0];
      selectedId = selected?.id ?? '';
      const target = selected?.equipmentSlots.find(slot => slot.id === slotId);
      if (!target) slotId = '';
      const equipment = selected?.equipment ?? {};
      const picker = !!target;
      const hasEquipment = picker && Object.hasOwn(equipment, slotId);
      const candidates: { id: string | number; label: string }[] = selected && target
        ? Object.entries(sharedInventory).filter(([key]) => equipItem(selected, sharedInventory, definitions.current, slotId, key))
          .map(([id, count]) => ({
            id, label: (hasEquipment ? '更换为  ' : '装备  ') + itemName(definitions.current, id) + '  ×' + count,
          }))
        : [];
      if (selected && hasEquipment && unequipItem(selected, sharedInventory, slotId)) {
        candidates.unshift({ id: UNEQUIP, label: '卸下装备' });
      }
      if (preview?.listId === 'equipment-candidates' && !candidates.some(candidate => candidate.id === preview?.key)) {
        preview = undefined;
      }
      return {
        'equipment.characters': characters.map(({ id, name }) => ({ id, name, selected: id === selectedId })),
        'equipment.character': selected?.name ?? '',
        ...detailBindings(selected),
        'equipment.slots': selected?.equipmentSlots.map(slot => ({
          id: slot.id, name: slot.name,
          content: Object.hasOwn(equipment, slot.id) ? itemName(definitions.current, equipment[slot.id]) : '〈无装备〉',
          fill: slot.id === slotId ? '#285d68' : '#1b2936',
        })) ?? [],
        'equipment.showEmpty': !selected?.equipmentSlots.length,
        'equipment.empty': !selected ? '队伍暂无角色' : selected.equipmentSlots.length ? '' : '该角色暂无装备格',
        'equipment.picker': picker,
        'equipment.pickerTitle': target ? '可装备物品 · ' + target.name : '',
        'equipment.candidates': candidates,
        'equipment.noCandidates': !candidates.length,
      };
    }

    let currentParty = party.current;
    let currentDefinitions = definitions.current;
    const unsubscribe = context.labState.subscribe(() => {
      if (currentParty === party.current && currentDefinitions === definitions.current) return;
      currentParty = party.current;
      currentDefinitions = definitions.current;
      overlay?.update(bindings());
    });
    function syncVisibility() {
      if (visible.input.checked) {
        selectedId = '';
        slotId = '';
        preview = undefined;
        overlay?.update(bindings());
        overlay?.show();
      } else {
        overlay?.hide();
      }
    }
    const visibility = bindOverlayVisibility(context, 'party-equipment', '显示角色装备 UI', visible.input, syncVisibility);
    return {
      async start() {
        const layer = await ui.open({
          id: 'party-equipment', presetKey: 'party_equipment', inputMode: 'modal',
          context: bindings(),
          onItemFocus(item) {
            if (!overlay) return;
            let next: typeof preview;
            if (item?.listId === 'slots' && typeof item.key === 'string') {
              next = { listId: 'slots', key: item.key };
            } else if (item?.listId === 'equipment-candidates' && (typeof item.key === 'string' || item.key === UNEQUIP)) {
              next = { listId: 'equipment-candidates', key: item.key };
            }
            if (preview?.listId === next?.listId && preview?.key === next?.key) return;
            preview = next;
            const selected = party.current.characters.find(character => character.id === selectedId);
            overlay.update({ ...overlay.nodes.getSnapshot().values, ...detailBindings(selected) });
          },
          onAction(action, _value, item) {
            const state = party.current;
            const selected = state.characters.find(character => character.id === selectedId);
            if (action === 'equipment.close') {
              slotId = '';
              preview = undefined;
            } else if (!item) {
              return;
            } else if (action === 'equipment.select' && item.listId === 'roster' && typeof item.key === 'string') {
              if (!state.characters.some(character => character.id === item.key)) return;
              selectedId = item.key;
              slotId = '';
              preview = undefined;
            } else if (action === 'equipment.slot' && item.listId === 'slots' && typeof item.key === 'string') {
              const id = item.key;
              if (!selected?.equipmentSlots.some(slot => slot.id === id)) return;
              slotId = id;
              preview = undefined;
            } else if (action === 'equipment.equip' && item.listId === 'equipment-candidates' && selected) {
              if (item.key !== UNEQUIP && typeof item.key !== 'string') return;
              const result = item.key === UNEQUIP
                ? unequipItem(selected, state.sharedInventory, slotId)
                : equipItem(selected, state.sharedInventory, definitions.current, slotId, item.key);
              if (!result) return;
              slotId = '';
              preview = undefined;
              partyData.replace({
                ...state,
                sharedInventory: result.inventory,
                characters: state.characters.map(character => character.id === selectedId ? result.character : character),
              });
              return;
            } else {
              return;
            }
            overlay?.update(bindings());
          },
        });
        if (disposed) return layer.dispose();
        overlay = layer;
        syncVisibility();
      },
      dispose() {
        disposed = true;
        visibility.dispose();
        unsubscribe();
        overlay?.dispose();
        panel.root.remove();
      },
    };
  },
};
