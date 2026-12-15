import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import catalog from '../../../config/sceneEnvironmentCatalog.json' with { type: 'json' };
import index from '../../../config/sceneEnvironmentPresets/index.json' with { type: 'json' };
import { resolvePresetCatalog, searchCatalog } from '../../../core/presetCatalog/resolvePresetCatalog.ts';
import { createPresetCatalogMenu } from '../../../core/presetCatalog/presetCatalogMenu.ts';

test('the scene index is covered once, with separate author groups and nested battle rules', () => {
  const keys = Object.keys(index.presets);
  const { paths } = resolvePresetCatalog(catalog, [...keys, 'battle-forest-night', 'new-key']);
  for (const key of keys) {
    assert.equal(paths.get(key)?.length, 1, key);
    assert.notEqual(paths.get(key)[0], '未分类', key);
  }
  assert.deepEqual(paths.get('battle-forest-night'), ['战斗场景 / 森林']);
  assert.deepEqual(paths.get('new-key'), ['未分类']);
  assert.equal(searchCatalog(paths, new Map(), '模型资源 Loafbrr').length,
    keys.filter(key => key.startsWith('artist-loafbrr-')).length);
});

test('explicit folders take priority, support aliases and skip missing keys', () => {
  const { paths } = resolvePresetCatalog({ version: 1, folders: [
    { id: 'rule', name: '规则', match: { prefix: 'a' } },
    { id: 'one', name: '一', presets: ['a', 'a', 'missing'] },
    { id: 'two', name: '二', presets: ['a'] },
  ] }, ['a', 'abc']);
  assert.deepEqual(paths.get('a'), ['一', '二']);
  assert.deepEqual(paths.get('abc'), ['规则']);
  assert.equal(paths.size, 2);
});

test('browse, search, select, persist favorites and record only successful loads', () => {
  const dom = new JSDOM('<body></body>', { url: 'https://example.test' });
  const { window } = dom;
  for (const key of ['window', 'document', 'HTMLElement', 'HTMLButtonElement', 'Node', 'localStorage']) {
    globalThis[key] = window[key];
  }
  try {
    let chosen;
    const names = new Map([['topdown-horror-mansion', '深夜豪宅'], ['minimal-city', '极简城市']]);
    function mount() {
      document.body.innerHTML = '<button id="open"></button><button id="star"></button>';
      const picker = createPresetCatalogMenu(catalog, 'test', document.querySelector('#open'),
        document.querySelector('#star'), key => { chosen = key; picker.select(key); });
      picker.update(names, 'minimal-city');
      return picker;
    }
    const item = id => document.querySelector('[data-command-menu-item="' + id + '"]');
    const open = () => document.querySelector('#open').click();
    const picker = mount();
    picker.loaded('minimal-city');
    open();
    item('folder:game').click();
    item('folder:topdown').click();
    item('preset:topdown-horror-mansion').click();
    assert.equal(chosen, 'topdown-horror-mansion');
    document.querySelector('#star').click();
    mount();
    open();
    item('folder:recent').click();
    assert.ok(item('preset:minimal-city'));
    assert.equal(item('preset:topdown-horror-mansion'), null);
    item('folder:favorites').click();
    assert.ok(item('preset:topdown-horror-mansion'));
    const input = document.querySelector('input');
    for (const query of ['不存在', '深夜 HORROR', '俯视场景']) {
      input.value = query;
      input.dispatchEvent(new window.Event('input'));
      assert.ok(item(query === '不存在' ? 'empty' : 'preset:topdown-horror-mansion'));
    }
    document.querySelector('.is-search-results').dispatchEvent(new window.Event('scroll'));
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    assert.equal(document.querySelector('#open').textContent, '深夜豪宅');
    assert.equal(document.querySelector('#star').getAttribute('aria-pressed'), 'true');
    assert.equal(document.querySelector('.command-menu-layer'), null);
  } finally { window.close(); }
});
