import { ATTRIBUTE_DEFINITIONS } from '../attribute-definitions/attributeDefinitions.labModule';
import { createLabSwitch, type LabModule } from '@/labs/kit';
import { PARTY_DATA_MEMORY } from '../party-data/partyData.memory';
import { LAB_PARTY_DATA } from '../party-data/partyData.service.ts';
import { bindOverlayVisibility } from '../ui-runtime/bindOverlayVisibility';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '../ui-runtime/uiRuntime.service';

export const partyAttributesLabModule: LabModule = {
  id: 'party-attributes',
  dependencies: ['ui-runtime', ATTRIBUTE_DEFINITIONS.key, PARTY_DATA_MEMORY.key],
  setup(context) {
    const rules = context.memory.acquire(ATTRIBUTE_DEFINITIONS);
    const party = context.memory.acquire(PARTY_DATA_MEMORY);
    const partyData = context.services.get(LAB_PARTY_DATA);
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel('party-attributes', '玩家队伍属性', { category: 'modules' });
    const visible = createLabSwitch('显示角色属性 UI', false);
    panel.content.append(visible.row);
    let overlay: LabUiOverlay | undefined;
    let disposed = false;
    let characters = party.current.characters;
    let definitions = rules.current;
    function inputs() {
      characters = party.current.characters;
      definitions = rules.current;
      return { roster: characters, definitions, getAttributes: partyData.getAttributes };
    }

    function syncVisibility() {
      if (!visible.input.checked) return overlay?.hide();
      overlay?.setInputs(inputs());
      overlay?.show();
    }
    const visibility = bindOverlayVisibility(
      context,
      'party-attributes',
      '显示角色属性 UI',
      visible.input,
      syncVisibility,
    );
    const unsubscribe = context.labState.subscribe(() => {
      if (visible.input.checked && (characters !== party.current.characters || definitions !== rules.current))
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
