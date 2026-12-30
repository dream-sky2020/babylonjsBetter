import type { LabModule } from '@/labs/kit';
import { setupUiRuntimeSystem } from './uiRuntime.system';
export { createLabUiRuntime } from './uiRuntime.system';

export const uiRuntimeLabModule: LabModule = {
  id: 'ui-runtime',
  setup: setupUiRuntimeSystem,
};
