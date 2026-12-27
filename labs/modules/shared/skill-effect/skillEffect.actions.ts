import { effectPlay, effectStopGroup, validateEffectAction } from '../../../../core/skill-effect/actions.ts';
import type { SkillEffectOrigin, SkillEffectRequest, SkillEffectService } from './skillEffect.service.ts';

function check(id: string, parameters: Readonly<Record<string, unknown>>) {
  const errors = validateEffectAction(id, parameters);
  if (errors.length) throw Error(errors.join(' '));
}

export function skillEffectActions(service: SkillEffectService) {
  return {
    async [effectPlay](parameters: Readonly<Record<string, unknown>>, origin: SkillEffectOrigin = {}) {
      check(effectPlay, parameters);
      const { waitForCompletion, ...request } = parameters;
      const instance = await service.play(request as SkillEffectRequest, {
        origin: { ...origin, commandId: effectPlay, waitForCompletion: waitForCompletion === true },
      });
      if (!waitForCompletion) return instance.inspect().status !== 'cancelled';
      const result = await instance.finished;
      if (result.status === 'failed') throw Error(result.error);
      return result.status === 'completed';
    },
    [effectStopGroup](parameters: Readonly<Record<string, unknown>>) {
      check(effectStopGroup, parameters);
      service.stopGroup(parameters.group as string);
      return true;
    },
  };
}
