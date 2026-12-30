const categories: [RegExp, string][] = [
  [/\.system\.tsx?$/, '系统逻辑'],
  [/\.labModule\.tsx?$/, '模块声明'],
  [/\.(memory|data|types|config)\.ts$/, '数据定义'],
  [/(panel|teamLists)\.tsx?$/i, '测试面板'],
  [/\.css$/, '样式'],
  [/\.test\.[cm]?[jt]sx?$/, '测试'],
];

export function moduleSources(paths: string[], id: string) {
  // The public player-camera module re-exports the first-person implementation.
  const folder = id === 'dungeon-player-camera' ? 'dungeon-first-person-camera' : id;
  const sharedPanel = id.startsWith('monster-') ? '../../modules/monster/monsterModuleUi.ts'
    : id.endsWith('-definitions') ? '../../modules/shared/definitionSummary.panel.ts'
    : undefined;
  return paths.flatMap(path => {
    if (path === sharedPanel) {
      return [{ path, name: path.split('/').pop()!, category: '测试面板', rank: 3 }];
    }
    const [, owner, name] = /^\.\.\/\.\.\/modules\/[^/]+\/([^/]+)\/(.+)$/.exec(path) ?? [];
    if (owner !== folder) return [];
    const index = categories.findIndex(([pattern]) => pattern.test(name));
    return [{ path, name, category: categories[index]?.[1] ?? '辅助逻辑', rank: index < 0 ? categories.length : index }];
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
}

const tabRoles: Record<string, string> = {
  system: '系统逻辑', panel: '测试面板', labModule: '模块声明', memory: '共享内存',
  config: '配置', data: '数据', types: '类型', protocol: '协议', service: '服务',
  runtime: '运行时', references: '引用', view: '视图',
};

export function sourceTabLabels(tabs: { name: string; moduleId: string }[]) {
  const multiple = new Set(tabs.map(tab => tab.moduleId)).size > 1;
  const labels = tabs.map(({ name, moduleId }) => {
    const stem = name.replace(/\.[^.]+$/, '');
    const role = tabRoles[stem.split('.').at(-1)!];
    const label = role || (name.endsWith('.css') ? '样式' : stem);
    return multiple ? moduleId + ' / ' + label : label;
  });
  return labels.map((label, i) => labels.indexOf(label) === labels.lastIndexOf(label)
    ? label : label + ' · ' + tabs[i].name);
}
