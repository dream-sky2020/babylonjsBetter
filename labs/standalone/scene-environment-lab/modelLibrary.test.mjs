import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createAssetIndex, migrateGalleryPreferences } from './modelLibrary.ts';
import { parseSceneEnvironmentPresetLibrary } from '../../../core/scene/sceneEnvironment.parser.ts';

const read = file => JSON.parse(readFileSync(new URL('../../../config/' + file, import.meta.url),'utf8'));
const folder = new URL('../../../config/modelAssetMetadata/',import.meta.url);
const records = Object.assign({}, ...readdirSync(folder).filter(f=>f.endsWith('.json')).map(f=>read('modelAssetMetadata/'+f)));
const assets = createAssetIndex(records);
test('gallery pages are bounded, disjoint and resolve every listed asset to its source and category', () => {
  const index = read('sceneEnvironmentPresets/index.json').presets;
  const groups = read('sceneEnvironmentCatalog.json').folders.find(g=>g.id==='by-use').children;
  const seen = new Set();
  for (const author of groups) for (const group of author.children) for (const key of group.presets) {
    const page = read('sceneEnvironmentPresets/'+index[key]);
    const parsed = parseSceneEnvironmentPresetLibrary({[key]:page})[key];
    assert.ok(parsed.models.length > 0 && parsed.models.length <= 48);
    for (const model of parsed.models) {
      const path = model.modelPath;
      assert.ok(!seen.has(path),path);
      seen.add(path);
      const record = assets.get('/'+path);
      assert.equal(record.author,author.name,path);
      assert.equal(path.split('/')[3],author.id==='root' ? path.split('/').at(-1) : 'artist_'+author.id,path);
      assert.equal(record.category,group.name,path);
      assert.equal(record.gallery,key);
      assert.ok(index[record.source],path);
      assert.ok(model.scaling.every(n=>Number.isFinite(n)&&n>0));
      if (record.status==='unknown') assert.equal(record.description,'');
    }
  }
  assert.equal(seen.size,Object.values(records).filter(m=>m.gallery).length);
  for (const [path,m] of Object.entries(records)) assert.ok(seen.has(path)||m.issues?.length,path);
});
test('Chinese descriptions, paths and layout suggestions are searchable with original paths',()=>{
  const selected=[];
  const add=path=>selected.push(path);
  const hit=assets.search('拼布被 oak',add)[0];
  hit.action();
  assert.equal(assets.get(selected[0]).name,'床');
  assert.equal(assets.get(selected[0]).status,'visual');
  const authors=assets.menu(add);
  const loaf=authors.find(e=>e.label==='Loafbrr');
  assert.deepEqual(loaf.children().slice(0,3).map(e=>e.label),['地板与地面','建筑零件','物体与道具']);
  assert.equal(authors.length,new Set(Object.values(records).map(m=>m.author)).size);
  function visit(items,author,category) {
    for (const item of items) {
      if (item.children) visit(item.children(),author,category);
      else {
        item.action();
        const m=assets.get(selected.at(-1));
        assert.equal(m.author,author);
        assert.equal(m.category,category);
      }
    }
  }
  for (const author of authors) for (const group of author.children()) visit(group.children(),author.label,group.label);
  assert.equal(new Set(selected.slice(1)).size,Object.keys(records).length);
  assert.ok(assets.search('三段式墙壁',add)[0].action);
  assert.ok(assets.search('地板',add).at(-1).children().length);
  assert.equal(assets.search('不存在的模型abcdef',add)[0].disabled,true);
});

test('split favorites follow all authors and recent entries follow the largest overlap',()=>{
  const pages=JSON.parse(readFileSync(new URL('./legacyGalleryPages.json',import.meta.url),'utf8'));
  const index=read('sceneEnvironmentPresets/index.json').presets;
  const old=Object.keys(pages).find(k=>pages[k].length>1);
  const store=new Map(['.recent','.favorites'].map(s=>['test'+s,JSON.stringify([old,'minimal-city'])]));
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  try {
    for (const key of Object.values(pages).flat()) assert.ok(index[key],key);
    for(let i=0;i<2;i++) migrateGalleryPreferences('test',pages);
    assert.deepEqual(JSON.parse(store.get('test.favorites')),[...pages[old],'minimal-city']);
    assert.deepEqual(JSON.parse(store.get('test.recent')),[pages[old][0],'minimal-city']);
  } finally { delete globalThis.localStorage; }
});
