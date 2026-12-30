import type { LabModule } from '@/labs/kit';
import { setupMonsterDissolvePreviewSystem } from './monsterDissolvePreview.system';

export const monsterDissolvePreviewLabModule: LabModule = {
  id: 'monster-dissolve-preview', dependencies: ['monster-visual-objects'],
  manifest: { kind: 'system', responsibility: '对选中的怪物播放独立 Lab 消散预设，身体与线稿消散，底部两层渐隐',
    core: [{ path: 'core/sprite/dissolve/createSpriteNoiseErodeOptions.ts', symbols: 'createSpriteNoiseErodeOptions', purpose: '复用独立怪物消散 Lab 的参数转换' },
      { path: 'core/effects/sprite-death/particles/createSpriteDeathParticles.ts', symbols: 'createSpriteDeathParticles', purpose: '复用同一消散粒子' }],
    services: ['消费 monster.visual-objects'], protocols: ['当前 Host 选择；消散预设只读'], scheduling: 'presentation / 210；不持有独立渲染循环' },
  setup: setupMonsterDissolvePreviewSystem,
};
