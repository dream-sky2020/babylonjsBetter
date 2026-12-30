import { readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { moduleSources, sourceTabLabels } from './sourceIndex.ts';

test('system first, scoped to one directory including nested helpers', () => {
  const paths = ['turn.panel.ts', 'turn.memory.ts', 'turn.labModule.ts', 'turn.system.ts',
    'turn.panel.css', 'turn.test.mjs', 'helpers/list.ts'].map(name => '../../modules/combat/turn/' + name);
  const result = moduleSources([...paths, '../../modules/combat/turn-extra/turn.ts'], 'turn');
  assert.deepEqual(result.map(file => file.category),
    ['系统逻辑', '模块声明', '数据定义', '测试面板', '样式', '测试', '辅助逻辑']);
  assert.equal(result.at(-1).name, 'helpers/list.ts');
  assert.deepEqual(moduleSources(paths, '../combat'), []);
});

test('legacy camera opens the implementation and TSX modules open their declaration', () => {
  const paths = ['../../modules/dungeon/dungeon-first-person-camera/camera.labModule.ts',
    '../../modules/dungeon/dungeon-player-camera/reexport.ts',
    '../../modules/shared/ui-runtime/helpers.ts', '../../modules/shared/ui-runtime/uiRuntime.labModule.tsx'];
  assert.equal(moduleSources(paths, 'dungeon-player-camera')[0].name, 'camera.labModule.ts');
  assert.equal(moduleSources(paths, 'ui-runtime')[0].name, 'uiRuntime.labModule.tsx');
});

test('all module directories resolve to their system entry or compatibility declaration', () => {
  const paths = readdirSync(new URL('../../modules/', import.meta.url), { recursive: true })
    .filter(file => /\.(tsx?|m?js|css)$/.test(file))
    .map(file => '../../modules/' + file.replaceAll('\\', '/'));
  const modules = paths.filter(path => /\.labModule\.tsx?$/.test(path));
  assert.ok(modules.length);
  for (const path of modules) {
    const id = path.split('/').at(-2);
    const sources = moduleSources(paths, id);
    if (id === 'dungeon-grid-debug') {
      assert.equal(sources[0].category, '模块声明');
      continue;
    }
    assert.equal(sources[0]?.category, '系统逻辑', id);
    assert.equal(sources.filter(entry => entry.category === '系统逻辑').length, 1, id);
    if (id.startsWith('monster-') || id.endsWith('-definitions')) {
      assert.ok(sources.some(entry => entry.category === '测试面板' &&
        /^(monsterModuleUi|definitionSummary.panel)\.ts$/.test(entry.name)), id);
    }
  }
});

test('compact source titles distinguish modules and duplicate roles', () => {
  const grid = name => ({ moduleId: 'grid', name });
  const tabs = [grid('grid.system.ts'), grid('grid.panel.ts'), grid('grid.labModule.ts'), grid('debugMesh.ts')];
  assert.deepEqual(sourceTabLabels(tabs), ['系统逻辑', '测试面板', '模块声明', 'debugMesh']);
  assert.deepEqual(sourceTabLabels([tabs[0], { moduleId: 'agent', name: 'agent.system.ts' }]),
    ['grid / 系统逻辑', 'agent / 系统逻辑']);
  assert.deepEqual(sourceTabLabels([grid('a.memory.ts'), grid('b.memory.ts')]),
    ['共享内存 · a.memory.ts', '共享内存 · b.memory.ts']);
});
