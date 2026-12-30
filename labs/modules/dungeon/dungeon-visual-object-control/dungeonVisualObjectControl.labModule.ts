import type { LabModule } from '@/labs/kit';
import { setupDungeonVisualObjectControlSystem } from './dungeonVisualObjectControl.system';
export { DUNGEON_VISUAL_OBJECT_CONTROL } from './dungeonVisualObjectControl.system';

export const dungeonVisualObjectControlLabModule: LabModule = {
  id: 'dungeon-visual-object-control', dependencies: ['dungeon-entity-visual-loader'],
  setup: setupDungeonVisualObjectControlSystem,
};
