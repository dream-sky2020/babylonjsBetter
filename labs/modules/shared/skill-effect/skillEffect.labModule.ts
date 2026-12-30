import type { LabModule } from '@/labs/kit/labKit.types';
import { setupSkillEffectSystem } from './skillEffect.system';

export const skillEffectLabModule: LabModule = {
  id: 'skill-effect',
  setup: setupSkillEffectSystem,
};
