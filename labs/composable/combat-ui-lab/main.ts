import { createLab } from '@/labs/kit';
import { uiRuntimeLabModule } from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import { partyDataLabModule } from '@/labs/modules/shared/party-data/partyData.labModule';
import { otherPartyDataLabModule } from '@/labs/modules/combat/other-party-data/otherPartyData.labModule';
import { turnManagerLabModule } from '@/labs/modules/combat/turn-manager/turnManager.labModule';
import '@/labs/kit/styles.css';

const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点 #root。');
const host = await createLab({
  root, labId: 'combat-ui-lab', title: '战斗 UI Lab', badge: '战斗 UI',
  description: '查看队伍数据，在回合管理面板显示或隐藏回合 UI。',
  objectTransforms: false,
  modules: ['party-data', 'other-party-data', 'turn-manager'],
  catalog: {
    [partyDataLabModule.id]: partyDataLabModule,
    [otherPartyDataLabModule.id]: otherPartyDataLabModule,
    [uiRuntimeLabModule.id]: uiRuntimeLabModule,
    [turnManagerLabModule.id]: turnManagerLabModule,
  },
});
window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
