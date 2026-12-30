import { createOtherPartyDataSystem } from './otherPartyData.system.ts';
import { mountOtherPartyPanel } from './otherPartyData.panel.ts';
import type { LabModule } from '@/labs/kit';
import { OTHER_PARTY_DATA_MEMORY } from './otherPartyData.memory.ts';

export const otherPartyDataLabModule: LabModule = {
  id: OTHER_PARTY_DATA_MEMORY.key,
  setup(context) {
    let panel: ReturnType<typeof mountOtherPartyPanel> | undefined;
    const system = createOtherPartyDataSystem(context, value => panel?.render(value));
    panel = mountOtherPartyPanel(context, system);
    return () => {
      panel?.dispose();
      system.dispose();
    };
  },
};
