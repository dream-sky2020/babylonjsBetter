import { PARTY_DATA_MEMORY } from '../../shared/party-data/partyData.memory.ts';
import { OTHER_PARTY_DATA_MEMORY } from '../other-party-data/otherPartyData.memory.ts';
import { createTurnManagerSystem } from './turnManager.system';
import { mountTurnPanel } from './turnManager.panel';
import { TURN_MANAGER_MEMORY, TurnPhase } from './turnManager.memory.ts';
import type { LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '@/labs/modules/shared/ui-runtime/uiRuntime.service';

export const turnManagerLabModule: LabModule = {
  id: TURN_MANAGER_MEMORY.key,
  dependencies: ['ui-runtime', PARTY_DATA_MEMORY.key, OTHER_PARTY_DATA_MEMORY.key],
  setup(context) {
    const ui = context.services.get(LAB_UI_RUNTIME);
    const system = createTurnManagerSystem(context);
    const inputs = () => ({ turn: system.current, roster: system.teams(), phases: TurnPhase });
    let overlay: LabUiOverlay | undefined;
    let visible = true;
    let disposed = false;
    const unmount = mountTurnPanel(context, system, show => {
      visible = show;
      if (show) overlay?.show();
      else overlay?.hide();
    });
    system.subscribe(() => overlay?.setInputs(inputs()));
    return {
      async start() {
        const layer = await ui.open({
          inputs: inputs(),
          id: TURN_MANAGER_MEMORY.key, presetKey: 'combat_turn_manager', inputMode: 'passthrough',
        });
        if (disposed) return layer.dispose();
        overlay = layer;
        layer.setInputs(inputs());
        if (!visible) layer.hide();
      },
      dispose() {
        disposed = true;
        unmount();
        system.dispose();
        overlay?.dispose();
      },
    };
  },
};
