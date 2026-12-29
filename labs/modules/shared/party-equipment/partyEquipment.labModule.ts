import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import { LAB_PARTY_DATA } from '../party-data/partyData.service.ts';
import { createLabSwitch, type LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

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
    let currentParty = party.current;
    let currentDefinitions = definitions.current;
    let currentRules = rules.current;
    const inputs = () => ({
      party: party.current,
      definitions: definitions.current,
      rules: rules.current,
      replace: (state: typeof currentParty) => partyData.replace(state),
    });
    const unsubscribe = context.labState.subscribe(() => {
      if (
        currentParty === party.current &&
        currentDefinitions === definitions.current &&
        currentRules === rules.current
      )
        return;
      currentParty = party.current;
      currentDefinitions = definitions.current;
      currentRules = rules.current;
      overlay?.setInputs(inputs());
    });
    function syncVisibility() {
      if (visible.input.checked) {
        overlay?.setInputs(inputs());
        overlay?.call('equipment.reset');
        overlay?.show();
      } else overlay?.hide();
    }
    const visibility = bindOverlayVisibility(
      context,
      'party-equipment',
      '显示角色装备 UI',
      visible.input,
      syncVisibility,
    );
    return {
      async start() {
        const layer = await ui.open({
          id: 'party-equipment',
          presetKey: 'party_equipment',
          inputMode: 'modal',
          inputs: inputs(),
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
