import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createUI, saveNewUI, type ComponentType } from './index.ts';
import { buildRoster } from './example.ts';
import catalog from './component-catalog.json' with { type: 'json' };
import { readUiPreviewPresets } from '../uiPreviewPresetStore.ts';
import { resolveUiNodeLayout } from '../../core/ui-document/uiDocument.layout.ts';
import { runtimeView } from '../../core/ui-document/uiRuntimeView.ts';

test('所有注册类型继承目录尺寸、版本与独立默认值',()=>{
  const ui=createUI('components');
  const types=Object.keys(catalog.components) as ComponentType[];
  for(const type of types) ui.add(type,{id:type});
  const doc=ui.build();
  assert.deepEqual(doc.rootIds,types);
  for(const type of types){
    const n=doc.nodes[type], def=catalog.components[type];
    assert.equal(n.definitionVersion,def.definitionVersion);
    assert.deepEqual(n.props,def.defaultProps);
    assert.notEqual(n.props,def.defaultProps);
    assert.deepEqual(n.layout,{mode:'absolute',x:0,y:0,...def.defaultSize,zIndex:types.indexOf(type)});
  }
});

test('手动 ID 与自动 ID 共存，快照不受继续编辑影响',()=>{
  const ui=createUI('title');
  const parent=ui.add('panel',{id:'header'}).rect(20,40,360,200);
  parent.add('label',{id:'label-1'});
  const item=parent.add('label',{name:'名称',rect:[4,8,120,24],bindings:{text:{source:'user.name',fallback:'无'}}});
  const snapshot=ui.build();
  item.props({content:'新值'}).bind('visible','user.online',false);
  const current=ui.build();
  assert.deepEqual(current.nodes.header.childIds,['label-1','label-2']);
  assert.equal(snapshot.nodes[item.id].parentId,'header');
  assert.deepEqual(snapshot.nodes[item.id].bindings,{text:{source:'user.name',fallback:'无'}});
  assert.notEqual(snapshot.nodes[item.id].props.content,'新值');
  assert.equal(current.nodes[item.id].bindings?.visible.fallback,false);
  assert.equal(resolveUiNodeLayout(current,item.id)?.layout.x,24);
  current.nodes.header.childIds.length=0;
  assert.equal(ui.build().nodes.header.childIds.length,2);
});

test('锚点按最终父级尺寸换算，重复构建不漂移',()=>{
  const ui=createUI('anchors',{canvas:{width:800,height:600}});
  const p=ui.add('panel');
  const n=p.add('label').rect(250,10,100,32).anchor(1,0);
  p.rect(10,20,360,150).anchor(0,0,1,0);
  const doc=ui.build();
  assert.deepEqual(doc,ui.build());
  assert.equal(resolveUiNodeLayout(doc,n.id)?.layout.x,260);
  doc.canvas.width+=100;
  assert.equal(resolveUiNodeLayout(doc,n.id)?.layout.x,360);
});

test('动态列表展开两行并解析行内绑定，保留原始模板与 CSS',()=>{
  const doc=buildRoster();
  const view=runtimeView(doc,doc.previewContext!);
  assert.deepEqual(view.warnings,[]);
  const rows=view.document.nodes.teams.childIds;
  assert.equal(rows.length,2);
  const values=rows.map(id=>{
    const [label,hp]=view.document.nodes[id].childIds.map(key=>view.document.nodes[key]);
    assert.match(hp.cssText!,/fill/);
    return [label.bindings?.text.fallback,hp.bindings?.value.fallback];
  });
  assert.deepEqual(values,[['先遣队',72],['后援队',48]]);
  assert.equal(doc.nodes.teams.childIds.length,1);
  assert.equal(Object.keys(doc.nodes).length,6);
});

test('无效节点、样式、绑定和跨文档模板不会写入树',()=>{
  const ui=createUI('reject'), p=ui.add('group',{id:'g'});
  assert.throws(()=>ui.add('missing' as ComponentType),/未知/);
  assert.throws(()=>ui.add('label',{id:'g'}),/重复/);
  assert.throws(()=>p.add('label',{css:'position:fixed'}),/CSS/);
  assert.throws(()=>p.add('image',{bindings:{text:'name'}}),/绑定槽/);
  assert.throws(()=>p.add('label',{rect:[1,2,3,4]}),/宽高/);
  assert.throws(()=>p.anchor(1,1,0,0),/锚点/);
  const other=createUI('other').add('group',{id:'g'}).add('label');
  assert.throws(()=>p.list('rows',other),/直接子节点/);
  assert.deepEqual(ui.build().nodes.g.childIds,[]);
});

test('通过编辑器存储接口写入并重读，拒绝覆盖已有预设',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ui-builder-'));
  try{
    const index=join(dir,'index.json');
    await writeFile(index,JSON.stringify({version:1,presets:{}}));
    const doc=buildRoster();
    await saveNewUI(doc,dir);
    const before=await readFile(index,'utf8');
    await assert.rejects(saveNewUI({...doc,name:'意外覆盖'},dir),/未写入/);
    assert.equal(await readFile(index,'utf8'),before);
    assert.deepEqual((await readUiPreviewPresets(dir))[doc.presetKey],doc);
  }finally{await rm(dir,{recursive:true,force:true})}
});
