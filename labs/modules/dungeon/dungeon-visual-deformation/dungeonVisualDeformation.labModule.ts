import type { LabModule } from '@/labs/kit';
import { setupDungeonVisualDeformationSystem } from './dungeonVisualDeformation.system';
export { DUNGEON_VISUAL_DEFORMATION_SERVICE_KEY, type DungeonVisualDeformationService } from './dungeonVisualDeformation.system';

export const dungeonVisualDeformationLabModule: LabModule = {
  id: 'dungeon-visual-deformation', dependencies: ['dungeon-overhead-view', 'dungeon-map-loader'],
  setup: setupDungeonVisualDeformationSystem,
};
