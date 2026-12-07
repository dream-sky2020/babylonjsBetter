import { createLab } from '@/labs/kit';
import { dungeonLabModuleCatalog } from '@/labs/modules/dungeon';
import '@/labs/kit/styles.css';

const root = document.querySelector('#root');
if (!(root instanceof HTMLElement)) throw new Error('缺少 Lab 根节点 #root。');

const host = await createLab({
  labId: 'dungeon-minimap-lab',
  root,
  title: '地牢小地图 Lab',
  description: '在「地图与场景」切换地图，对照右上角的固定格内阻碍。',
  modules: ['dungeon-minimap', 'dungeon-overhead-view', 'dungeon-config'],
  catalog: dungeonLabModuleCatalog,
});

window.addEventListener('pagehide', event => { if (!event.persisted) host.dispose(); });
