import type { LabModule } from '@/labs/kit/labKit.types';
import { dialogueQuestAcceptedEvent, dialogueRewardEvent } from './dialogue.protocol';
import { setupDialogueSystem } from './dialogue.system';

export const dialogueLabModule: LabModule = {
  id: 'dialogue', dependencies: ['ui-runtime'],
  events: [{ definition: dialogueQuestAcceptedEvent, publishes: true }, { definition: dialogueRewardEvent, publishes: true }],
  setup: setupDialogueSystem,
};
