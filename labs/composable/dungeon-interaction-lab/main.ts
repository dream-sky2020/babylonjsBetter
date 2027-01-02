import { skillEffectLabModule } from '@/labs/modules/shared/skill-effect';
import { createLab } from '@/labs/kit';
import { dungeonLabModuleCatalog } from '@/labs/modules/dungeon';
import { uiRuntimeLabModule } from '@/labs/modules/shared/ui-runtime/uiRuntime.labModule';
import { dialogueLabModule } from '@/labs/modules/shared/dialogue/dialogue.labModule';
import { inputHintsLabModule } from '@/labs/modules/shared/input-hints/inputHints.labModule';
import { partyDataLabModule } from '@/labs/modules/shared/party-data/partyData.labModule';
import { dungeonDialogueInteractionLabModule } from '@/labs/modules/dungeon/dungeon-dialogue-interaction/dungeonDialogueInteraction.labModule';
import '@/labs/kit/styles.css';
const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点。');
const host = await createLab({ labId: 'dungeon-interaction-lab', root, title: '地牢交互测试 Lab',
  description: '南侧棋盘第 14 行的红蓝球在 (7,14) 重叠 3 秒，穿过彼此后折返。站上金色机关 (6,12) 按 E 固定堆叠，从 (7,13) 向南推球。站上绿色机关 (8,12) 按 E 恢复巡逻。第 10 行 x=8 至 12 依次为同步、分段、持续、冲击、惯性，站上按 E 复位东组并切换模式，从 (11,13) 向南推，持续模式请长按。西组 (3,14) 默认只推上层，东组 (11,14) 默认同步整组推动。第 12 行按 E，橙色 (2,12) 和紫色 (10,12) 改变各组规则，绿色 (4,12) 和 (12,12) 分别复位。第 17 行 (6,17) 强化玩家整组推动，(8,17) 恢复。面向向导按 E 交谈；面向 (5,1) 的复苏护盾宝箱按 E 播放特效；在 (7,1) 的鸣雷宝箱前按 E，通过对话触发落雷三连；蓝色出生格 (1,2) 可重复调查，向西蓝格 (0,2) 每次进入地图只调查一次；向东黄格 (2,2) 自动对话，结束后按 E 传送。',
  badge: '',
  modules: ['dungeon-dialogue-interaction', 'dungeon-transition', 'dungeon-variable-trigger', 'dungeon-agent', 'dungeon-config', 'player-appearance', 'dungeon-contact-response-debug', 'input-hints', 'party-data', 'skill-effect'],
  catalog: { ...dungeonLabModuleCatalog, [skillEffectLabModule.id]: skillEffectLabModule, [uiRuntimeLabModule.id]: uiRuntimeLabModule, [dialogueLabModule.id]: dialogueLabModule,
    [dungeonDialogueInteractionLabModule.id]: dungeonDialogueInteractionLabModule, [inputHintsLabModule.id]: inputHintsLabModule,
    [partyDataLabModule.id]: partyDataLabModule },
});
window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
