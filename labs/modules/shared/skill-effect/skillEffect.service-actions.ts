import { effectPlay, effectStopGroup, validateEffectAction } from '../../../../core/skill-effect/actions.ts';
import type { ServiceDescriptions } from '../../../kit/serviceActions.ts';
const common = { owner: 'skill-effect', category: '特效', fields: {}, editor: 'skill-effect' } as const;
export default {
  [effectPlay]: {
    ...common,
    label: '播放特效',
    description: '播放指定特效预设，可等待播放结束。',
    validate: (p) => validateEffectAction(effectPlay, p),
  },
  [effectStopGroup]: {
    ...common,
    label: '停止分组特效',
    description: '停止指定分组中的特效。',
    validate: (p) => validateEffectAction(effectStopGroup, p),
  },
} satisfies ServiceDescriptions;
