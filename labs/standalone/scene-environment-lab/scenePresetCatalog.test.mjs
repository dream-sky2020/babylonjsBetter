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
    window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    const q = selector => document.querySelector(selector);
    const open = () => q('#open').click();
    const search = value => {
      q('.preset-search').value = value;
      q('.preset-search').dispatchEvent(new window.Event('input'));
    };
    const picker = mount();
    picker.loaded('minimal-city');
    open();
    assert.equal(q('.preset-row').dataset.key,'minimal-city');
    assert.equal(q('dialog nav'), null);
    search('深夜 HORROR');
    q('.preset-row').click();
    assert.equal(chosen, 'topdown-horror-mansion');
    q('#star').click();
    picker.dispose();
    const restored = mount();
    open();
    assert.equal(q('h3').textContent.includes('最近打开'),true);
    assert.deepEqual([...document.querySelectorAll('.preset-row')].map(r=>r.dataset.key),['minimal-city','topdown-horror-mansion']);
    q('footer button').click();
    assert.equal(q('dialog').dataset.mode,'browser');
    q('.caret').click();
    assert.equal(q('.caret').getAttribute('aria-expanded'),'true');
    search('不存在');
    assert.equal(q('footer .primary').disabled,true);
    search('俯视场景');
    q('.preset-search').dispatchEvent(new window.KeyboardEvent('keydown', { key:'Enter', bubbles:true }));
    assert.equal(q('#open').textContent, '深夜豪宅');
    assert.equal(q('#star').getAttribute('aria-pressed'), 'true');
    assert.equal(q('dialog').open,false);
    window.dispatchEvent(new window.KeyboardEvent('keydown',{key:'o',ctrlKey:true}));
    assert.equal(q('dialog').open,true);
    q('nav button').click();
    assert.equal(q('.preset-row').dataset.key,'minimal-city');
    restored.dispose();
  } finally { window.close(); }
});

test('opening a folder selects its first preset and scopes quick rows, recents, favorites and search', () => {
  const { window } = new JSDOM('<body><button id="open"></button><button id="star"></button></body>', {url:'https://example.test'});
  const { document, localStorage } = window;
  Object.assign(globalThis,{window,document,localStorage});
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  const q = selector => document.querySelector(selector);
  const keys = () => [...document.querySelectorAll('.preset-row')].map(row=>row.dataset.key);
  const scenes = ['a1','a2','a3','a4','a5',...Array.from({length:12},(_,i)=>'b'+i)];
  const tree = {version:1,folders:[{id:'a',name:'实验',presets:['a1','a2','a3','a4'],children:[{id:'child',name:'子目录',presets:['a5']}]},{id:'empty',name:'空目录'}]};
  localStorage.setItem('scope.favorites',JSON.stringify(['a1','b1','a4']));
  const chosen = [];
  const mount = () => {
    const picker = createPresetCatalogMenu(tree,'scope',q('#open'),q('#star'),key => {
      chosen.push(key);
      picker.select(key);
    });
    picker.update(new Map(scenes.map(k=>[k,k])),'b11');
    return picker;
  };
  try {
    const picker = mount();
    for (const key of scenes.filter(k=>k!=='a5')) picker.loaded(key);
    q('#open').click();
    assert.match(q('h3').textContent,/最近打开.*3/);
    q('footer button').click();
    q('[data-group="folder/a"]').click();
    assert.equal(q('.preset-row.active'),null);
    assert.equal(q('.primary').disabled,true);
    q('.preset-use-folder').click();
    assert.deepEqual(chosen,['a1']);
    assert.equal(q('#open').textContent,'a1');
    assert.equal(q('dialog').open,false);
    q('#open').click();
    assert.equal(q('.preset-folder-list .active').dataset.key,'a1');
    q('.preset-scope button').click();
    q('.preset-use-folder').click();
    assert.deepEqual(chosen,['a1']);
    picker.loaded('a1');
    q('#open').click();
    assert.equal(q('dialog').dataset.mode,'quick');
    assert.deepEqual(keys(),['a1','a4','a3','a4','a1','a1','a2','a3','a4','a5']);
    assert.deepEqual([...document.querySelectorAll('h3')].map(el=>el.textContent.trim().slice(-1)),['3','2','5']);
    q('input').value = 'b1';
    q('input').dispatchEvent(new window.Event('input'));
    assert.deepEqual(keys(),[]);
    picker.dispose();
    const again = mount();
    q('#open').click();
    assert.deepEqual(keys(),['a1','a4','a3','a4','a1','a1','a2','a3','a4','a5']);
    again.select('a4');
    const input = q('input');
    input.dispatchEvent(new window.Event('input'));
    assert.equal(q('.preset-folder-list .active').dataset.key,'a4');
    assert.equal(q('.preset-shortcuts .active'),null);
    input.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));
    assert.equal(q('.preset-folder-list .active').dataset.key,'a5');
    q('.preset-scope button').click();
    q('[data-group="folder/empty"]').click();
    q('.preset-use-folder').click();
    assert.deepEqual(keys(),[]);
    q('.preset-scope button:last-child').click();
    assert.deepEqual(keys().slice(0,3),['a1','b11','b10']);
    assert.deepEqual(chosen,['a1']);
    again.dispose();
  } finally { window.close(); }
});
