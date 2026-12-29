import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildRoster } from './example.ts';
import { createUI, validateUI, type ComponentType } from './index.ts';
import catalog from './component-catalog.json' with { type:'json' };

test('所有组件的默认配置均符合目录，示例列表可展开且源文档不变',()=>{
  const ui=createUI('defaults');
  for(const type of Object.keys(catalog.components))ui.add(type as ComponentType);
  assert.deepEqual(ui.validate().issues,[]);
  const doc=buildRoster(), before=structuredClone(doc);
  const report=validateUI(doc);
  assert.deepEqual(report.issues,[]);
  assert.equal(report.counts.nodes,6);
  assert.equal(report.counts.bindings,2);
  assert.equal(report.counts.lists,1);
  const preview=validateUI(doc,{context:{teams:[{id:'dup'},{id:'dup'}]}});
  assert.ok(preview.issues.some(i=>i.code==='preview'));
  assert.deepEqual(doc,before);
});

test('在默认值补齐之前拦截损坏的原始文档和层级',()=>{
  for(const raw of [null,[],{schemaVersion:1}, {...buildRoster(),canvas:{width:0,height:100}}])
    assert.equal(validateUI(raw).ok,false);
  const doc=buildRoster();
  doc.rootIds.push('gone');
  assert.ok(validateUI(doc).issues.some(i=>i.code==='hierarchy'));
  doc.rootIds.pop();
  doc.nodes.roster.childIds.push('teams');
  assert.ok(validateUI(doc).issues.some(i=>i.code==='hierarchy'));
});

test('按节点定位组件、属性、布局、CSS 和绑定错误',()=>{
  const doc=buildRoster();
  doc.nodes.roster.type='unregistered';
  const n=doc.nodes['label-1'];
  Object.assign(n.props,{fontSize:0,italic:1,align:'bad',typo:1});
  n.opacity=4;
  n.layout={...n.layout,zIndex:Infinity};
  n.cssText='body { color: red; }';
  n.bindings={missing:{source:'x'},text:{source:'$item.name'},visible:{source:''}};
  const result=validateUI(doc);
  assert.equal(result.ok,false);
  for(const code of ['component','property','range','unknown-prop','layout','opacity','css','binding','scope','binding-source'])
    assert.ok(result.issues.some(i=>i.code===code&&i.nodeId===(code==='component'?'roster':n.id)),code);
});

test('校验直接子模板、导航引用和显式上下文',()=>{
  const doc=buildRoster();
  doc.nodes.teams.props.listTemplate='label-1';
  assert.ok(validateUI(doc).issues.some(i=>i.code==='template'));
  const ui=createUI('navigation');
  ui.add('button','上').props({navDown:'bottom'}).bind('visible','state.active');
  assert.ok(ui.validate().issues.some(i=>i.code==='reference'));
  ui.add('button',{id:'bottom'});
  assert.deepEqual(ui.validate().issues,[]);
  assert.equal(ui.validate({context:{}}).issues[0].code,'source');
  assert.deepEqual(ui.validate({context:{state:{active:true}}}).issues,[]);
});

test('本地资源缺失提示，不请求外部资源',()=>{
  const ui=createUI('images');
  const img=ui.add('image').props({src:'/component-catalog.json?v=1'});
  const opts={publicDir:fileURLToPath(new URL('.',import.meta.url))};
  assert.deepEqual(ui.validate(opts).issues,[]);
  img.props({src:'/missing.png'});
  assert.equal(ui.validate(opts).issues[0].code,'asset');
  img.props({src:'https://example.invalid/image.png'});
  assert.equal(ui.validate(opts).counts.assets,0);
});

test('业务组件加空外框仍建议拆分，专用地图不提示',()=>{
  const ui=createUI('turn');
  ui.add('panel').add('combat-turn');
  const r=ui.validate();
  assert.equal(r.ok,true);
  assert.equal(r.issues[0].code,'composition');
  assert.match(r.issues[0].message,/label/);
  const map=createUI('map');
  map.add('dungeon-minimap');
  assert.deepEqual(map.validate().issues,[]);
});

test('命令行可按 Key 输出 JSON，读取失败时继续检查其他预设',()=>{
  const run=spawnSync(process.execPath,['--experimental-strip-types',fileURLToPath(new URL('./check.ts',import.meta.url)),
    '--json','missing-test-ui-key','dungeon_minimap'],{encoding:'utf8'});
  assert.equal(run.status,1);
  const out=JSON.parse(run.stdout);
  assert.equal(out.errors,1);
  assert.equal(out.reports[1].ok,true);
});
