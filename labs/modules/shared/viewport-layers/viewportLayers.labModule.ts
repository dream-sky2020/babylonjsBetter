import type { LabModule } from '@/labs/kit';
import { setupViewportLayersSystem } from './viewportLayers.system';

export const viewportLayersLabModule: LabModule = {
  id: 'viewport-layers',
  setup: setupViewportLayersSystem,
};
