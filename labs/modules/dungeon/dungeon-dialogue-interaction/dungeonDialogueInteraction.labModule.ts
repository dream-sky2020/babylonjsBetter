import type { LabModule } from '@/labs/kit';
import { setupDungeonDialogueInteractionSystem } from './dungeonDialogueInteraction.system';

export const dungeonDialogueInteractionLabModule: LabModule = {
  id: 'dungeon-dialogue-interaction', dependencies: ['dungeon-interaction', 'dungeon-interact-trigger', 'dungeon-spatial-trigger', 'dungeon-map-action-executor', 'dialogue', 'dungeon-map-loader', 'dungeon-libraries'],
  setup: setupDungeonDialogueInteractionSystem,
};
