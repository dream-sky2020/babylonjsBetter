import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createUI, openUI, saveNewUI } from './index.ts';
import { buildRoster } from './example.ts';
import { resolveUiNodeLayout } from '../../core/ui-document/uiDocument.layout.ts';

async function fixture(run:(dir:string,file:string)=>Promise<void>){
  const dir=await mkdtemp(join(tmpdir(),'ui-patch-'));
  try{
    await writeFile(join(dir,'index.json'),JSON.stringify({version:1,presets:{}}));
    await saveNewUI(buildRoster(),dir);
    await run(dir,join(dir,'builder_roster.json'));
  }finally{await rm(dir,{recursive:true,force:true})}
}

test('局部保存保留未识别字段、手工缺省、绑定回退、兄弟节点和索引',()=>fixture(async(dir,file)=>{
  const raw=JSON.parse(await readFile(file,'utf8'));
  const title=raw.nodes['label-1'];
  title.extension={editor:'custom'};
  title.bindings={text:{source:'old.name',fallback:'旧值'},visible:{source:'old.visible'}};
  delete title.locked;
  raw.nodes.roster.layout.extra=42;
  raw.extension=['manual'];
  const original=JSON.stringify(raw);
  await writeFile(file,original);
  const index=await readFile(join(dir,'index.json'),'utf8');
  const ui=await openUI('builder_roster',dir);
  assert.equal(await ui.save(),0);
  assert.equal(await readFile(file,'utf8'),original);
  ui.find(title.id).patch({props:{content:'新标题'}}).bind('text','new.name');
  assert.deepEqual(ui.diff().map(d=>d.path.join('.')).sort(),['nodes.label-1.bindings.text.source','nodes.label-1.props.content']);
  assert.equal(await ui.save(),2);
  title.props.content='新标题';
  title.bindings.text.source='new.name';
  assert.deepEqual(JSON.parse(await readFile(file,'utf8')),raw);
  assert.deepEqual(ui.diff(),[]);
  ui.find(title.id).unbind('visible');
  assert.equal(await ui.save(),1);
  assert.equal(await readFile(join(dir,'index.json'),'utf8'),index);
  assert.deepEqual((await openUI('builder_roster',dir)).build().nodes[title.id].bindings,{text:title.bindings.text});
}));

test('并行编辑只有首次保存成功，扩展字段的外部变更同样阻止旧快照写入',()=>fixture(async(dir,file)=>{
  const a=await openUI('builder_roster',dir), b=await openUI('builder_roster',dir);
  a.find('teams').patch({name:'手工'});
  b.find('roster').patch({name:'脚本'});
  const results=await Promise.allSettled([a.save(),b.save()]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const c=await openUI('builder_roster',dir);
  const changed=JSON.stringify({...JSON.parse(await readFile(file,'utf8')),custom:123});
  await writeFile(file,changed);
  c.find('teams').patch({name:'覆盖'});
  await assert.rejects(c.save(),/外部修改/);
  assert.equal(await readFile(file,'utf8'),changed);
  assert.equal(c.diff().length,1);
  await assert.rejects(openUI('missing',dir),/不存在/);
}));

test('仅替换指定作用域的最后一条声明，保留缩进、注释与其他状态',()=>{
  const ui=createUI('styles');
  const before='/* title */ color: red; color:  green /* manual */;\n&:hover {color: blue;}';
  const label=ui.add('label').css(before);
  label.setStyle('color','gold').setStyle('color','pink','&:hover');
  assert.equal(label.snapshot().cssText,before.replace('green','gold').replace('blue','pink'));
  label.setStyle('font-size','20px','& [data-ui-part="text"]');
  assert.match(label.snapshot().cssText!,/font-size: 20px/);
  assert.throws(()=>label.setStyle('color','red;opacity:0'),/CSS/);
  assert.throws(()=>label.setStyle('width','30px'),/CSS/);
});

test('批量查询、插入、克隆、改父级与删除保护列表引用和锚点',()=>fixture(async(dir)=>{
  const ui=await openUI('builder_roster',dir);
  assert.equal(ui.findAllByType('label').length,2);
  assert.throws(()=>ui.find('missing'),/不存在/);
  const row=ui.find('teams').snapshot().childIds[0];
  assert.throws(()=>ui.move(row,null),/listTemplate/);
  assert.throws(()=>ui.remove(row),/listTemplate/);
  assert.throws(()=>ui.move('roster',row),/循环/);
  const clone=ui.clone('teams').snapshot();
  assert.equal(clone.props.listTemplate,clone.childIds[0]);
  assert.notEqual(clone.childIds[0],row);
  ui.remove(clone.id);
  const child=ui.find('roster').add('image',{id:'badge'}).rect(10,10,30,30);
  ui.move(child.id,null);
  assert.equal(resolveUiNodeLayout(ui.build(),child.id)?.layout.x,50);
  ui.find('roster').rect(70,30,400,200);
  assert.equal(ui.build().nodes.roster.layout.mode,'rect-transform');
  await ui.save();
  const reopened=await openUI('builder_roster',dir);
  assert.ok(reopened.build().rootIds.includes('badge'));
  const stale=reopened.find('badge');
  reopened.remove('badge');
  assert.throws(()=>stale.props({src:'bad'}),/已移除/);
}));

test('锁定节点、锁定后代和控件引用受保护',()=>{
  const ui=createUI('locks');
  const parent=ui.add('panel');
  const child=parent.add('group');
  child.add('label',{locked:true});
  assert.throws(()=>ui.remove(parent.id),/锁定/);
  assert.throws(()=>ui.move(child.id,null),/锁定/);
  const locked=ui.add('panel',{locked:true});
  assert.throws(()=>locked.add('button'),/锁定/);
  assert.throws(()=>locked.patch({name:'x'}),/锁定/);
  const button=ui.add('button');
  ui.add('button').props({navLeft:button.id});
  assert.throws(()=>ui.remove(button.id),/navLeft/);
});

test('无法无损写入 JSON 的变更不修改文件',()=>fixture(async(dir,file)=>{
  const before=await readFile(file,'utf8');
  const ui=await openUI('builder_roster',dir);
  ui.find('teams').props({gapX:NaN});
  await assert.rejects(ui.save(),/无损/);
  assert.equal(await readFile(file,'utf8'),before);
}));

test('拒绝无效新建和局部写入，允许保留历史问题并修改其他字段',()=>fixture(async(dir,file)=>{
  const raw=JSON.parse(await readFile(file,'utf8'));
  raw.nodes['label-1'].props.fontSize=-1;
  await assert.rejects(saveNewUI({...raw,presetKey:'broken'},dir),/fontSize/);
  await assert.rejects(readFile(join(dir,'broken.json')), {code:'ENOENT'});
  await writeFile(file,JSON.stringify(raw));
  const ui=await openUI('builder_roster',dir);
  assert.equal(ui.validate().ok,false);
  ui.find('label-1').props({content:'新标题'});
  await ui.save();
  const before=await readFile(file,'utf8');
  ui.find('label-1').props({fontSize:-2});
  await assert.rejects(ui.save(),/fontSize/);
  assert.equal(await readFile(file,'utf8'),before);
  ui.find('label-1').props({fontSize:20});
  assert.equal(ui.validate().ok,true);
  await ui.save();
}));
