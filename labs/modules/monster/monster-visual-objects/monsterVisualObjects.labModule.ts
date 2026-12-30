import type { LabModule } from '@/labs/kit';
import { setupMonsterVisualObjectsSystem } from './monsterVisualObjects.system';

export const monsterVisualObjectsLabModule: LabModule = {
  id: 'monster-visual-objects',
  manifest: { kind: 'system', responsibility: '创建、管理和编辑四层怪物视觉对象；持有对象文档、属性、历史及本机保存',
    core: [{ path: 'core/monster/render/createLayeredMonster.ts', symbols: 'createLayeredMonster', purpose: '纯四层精灵渲染与稳定图层父节点' }],
    services: ['monster.visual-objects'], protocols: ['Host 对象树、变换及领域属性接口'], scheduling: 'presentation / 200 只推进视觉材质时间，无战场或动作能力' },
  setup: setupMonsterVisualObjectsSystem,
};
