import { createLab } from '@/labs/kit';
import { uiRuntimeLabModule } from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import { combatUiLabModule } from '@/labs/modules/combat/combat-ui/combatUi.labModule';
import '@/labs/kit/styles.css';

const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点 #root。');
const host = await createLab({
  root, labId: 'combat-ui-lab', title: '战斗行动顺序 Lab', badge: '战斗 UI',
  description: '逐步推进双方行动，观察剩余次数、队伍交接和回合重置。',
  modules: ['combat-ui'],
  catalog: { [uiRuntimeLabModule.id]: uiRuntimeLabModule, [combatUiLabModule.id]: combatUiLabModule },
});
window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
