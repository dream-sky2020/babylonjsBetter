import type { LabContext } from '../../../kit/labKit.types.ts';
import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { ITEM_DEFINITIONS } from '../item-definitions/itemDefinitions.labModule';
import { LAB_PARTY_DATA } from '../party-data/partyData.service.ts';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

import { mountPartyEquipmentPanel } from './partyEquipment.panel';

export function createPartyEquipmentSystem(context: LabContext) {
  const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
  const party = context.memory.acquire(PARTY_DATA_MEMORY);
  const partyData = context.services.get(LAB_PARTY_DATA);
  const definitions = context.memory.acquire(ITEM_DEFINITIONS);
  const ui = context.services.get(LAB_UI_RUNTIME);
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
  function syncVisibility(show: boolean) {
    if (show) {
      overlay?.setInputs(inputs());
      overlay?.call('equipment.reset');
      overlay?.show();
    } else overlay?.hide();
  }
  const panel = mountPartyEquipmentPanel(context, syncVisibility);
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
      syncVisibility(panel.visible);
    },
    dispose() {
      disposed = true;
      panel.dispose();
      unsubscribe();
      overlay?.dispose();
    },
  };
}
