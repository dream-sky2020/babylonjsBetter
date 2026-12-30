import type { LabModule } from '@/labs/kit';
import { setupMessageBarSystem } from './messageBar.system';

export const messageBarLabModule: LabModule = {
  id: 'message-bar', dependencies: ['ui-runtime'],
  setup: setupMessageBarSystem,
};
