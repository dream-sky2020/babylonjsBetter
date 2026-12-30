import type { LabContext } from '../../../kit/labKit.types.ts';
import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_PARTY_DATA } from '../party-data/partyData.service.ts';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

import { mountPartyAttributesPanel } from './partyAttributes.panel';

export function createPartyAttributesSystem(context: LabContext) {
  const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
  const party = context.memory.acquire(PARTY_DATA_MEMORY);
  const partyData = context.services.get(LAB_PARTY_DATA);
  const ui = context.services.get(LAB_UI_RUNTIME);
  let overlay: LabUiOverlay | undefined;
  let disposed = false;
  let characters = party.current.characters;
  let definitions = rules.current;
  function inputs() {
    characters = party.current.characters;
    definitions = rules.current;
    return { roster: characters, definitions, getAttributes: partyData.getAttributes };
  }

  function syncVisibility(show: boolean) {
    if (!show) return overlay?.hide();
    overlay?.setInputs(inputs());
    overlay?.show();
  }
  const panel = mountPartyAttributesPanel(context, syncVisibility);
  const unsubscribe = context.labState.subscribe(() => {
    if (panel.visible && (characters !== party.current.characters || definitions !== rules.current))
      overlay?.setInputs(inputs());
  });
  return {
    async start() {
      const layer = await ui.open({
        id: 'party-attributes',
        presetKey: 'party_attributes',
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
