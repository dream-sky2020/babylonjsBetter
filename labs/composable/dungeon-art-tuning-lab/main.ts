import { createLab } from '@/labs/kit';
import { dungeonLabModuleCatalog } from '@/labs/modules/dungeon';
import '@/labs/kit/styles.css';

const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点 #root。');

const host = await createLab({
  labId: 'dungeon-art-tuning-lab',
  root,
  title: '地牢美术调试 Lab',
  description: '用 WASD 移动主角，调整俯视镜头和脚底偏移；出生点东侧的斜楼梯可以验证接触导向。',
  badge: '',
  modules: ['dungeon-config', 'player-appearance', 'dungeon-contact-response-debug'],
  catalog: dungeonLabModuleCatalog,
});

window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
