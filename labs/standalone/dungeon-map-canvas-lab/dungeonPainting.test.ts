import test from 'node:test';
import assert from 'node:assert/strict';
import { createDungeonMapData } from '../../../core/map/dungeonMap.create.ts';
import { migrateDungeonMapToDocumentV2 } from '../../../core/map-document/dungeonMapDocument.migrate.ts';
import { DungeonMapDocumentQuery } from '../../../core/map-document/dungeonMapDocument.query.ts';
import { DungeonMapDocumentStore } from '../../../core/map-document/dungeonMapDocument.store.ts';
import { applyDraft, copyRegion, flood, paintCells, pasteProperties, pasteRegion, raster, resolveSlot, tile } from './dungeonPainting.ts';

function fixture(loop=false) {
  const map=createDungeonMapData({id:'paint',width:5,height:3,mode:loop?'loop':'bounded'});
  const store=new DungeonMapDocumentStore(migrateDungeonMapToDocumentV2({presetKey:'test',name:'test',map}).document);
  return {store,query:()=>new DungeonMapDocumentQuery(store.getDocument())};
}
const stamp={name:'test',entity:{id:'sample',entityType:'spatial-object',name:'测试',components:[
  {id:'body',type:'spatial-body',version:1,mobility:'fixed',activeByDefault:true,pushable:false,initialFacing:'south',movementProfileId:'ground'}
]}};

test('连续笔迹补齐、矩形反拖、单命令撤回重做且过期预览无法提交',()=>{
  const {store,query}=fixture(), doc=store.getDocument();
  assert.equal(raster(tile(4,1),tile(0,2)).length,5);
  const cells=raster(tile(3,2),tile(1,1),true);
  assert.equal(cells.length,6);
  const draft=paintCells(query(),cells.concat(cells),stamp,false,'矩形');
  assert.equal(draft.changes.length,6);
  assert.equal(store.dirty,false);
  store.execute({label:draft.label,apply:d=>applyDraft(d,draft)});
  assert.equal(query().getEntitiesAt({kind:'tile',tileId:doc.grid.tileIds[6]}).length,1);
  assert.throws(()=>applyDraft(store.getDocument(),draft),/地图已变化/);
  store.undo();assert.equal(store.getDocument(),doc);assert.equal(store.canUndo,false);
  store.redo();assert.equal(store.dirty,true);
});

test('填充在同实体类型四向扩展，遵守循环边界和阻挡边',()=>{
  for (const loop of [false,true]) {
    const {query,store}=fixture(loop);
    const band=[1,3].flatMap(x=>raster(tile(x,0),tile(x,2)));
    const plan=paintCells(query(),band,stamp,false,'实体');
    store.execute({label:'实体',apply:d=>applyDraft(d,plan)});
    assert.equal(flood(query(),tile(0,0)).length,loop?6:3);
  }
  const {query,store}=fixture();
  for (const direction of ['east','south'] as const) {
    const target=resolveSlot(query(),{...tile(0,0),mode:'shared',direction});
    store.addEntityAt(target,{...stamp.entity,id:direction,components:[
      {...stamp.entity.components[0],id:'body'+direction},
      {id:'c'+direction,type:'spatial-collider',version:1,shape:'boundary',response:'block',footprint:'center',radius:.25,halfWidth:.5,halfHeight:.5,offsetX:0,offsetY:0}
    ]});
  }
  assert.equal(flood(query(),tile(0,0)).length,1);
});

test('区域副本使用新 ID，保留内部共享挂载；擦除单处不删除其他挂载',()=>{
  const {query,store}=fixture();
  const dest=(x:number)=>resolveSlot(query(),tile(x,0));
  const shared={name:'多挂载',entity:{id:'sample',entityType:'tile',components:[{id:'data',type:'legacy-data',version:1,data:{test:1}}]}};
  store.addEntityAt(dest(0),shared.entity);
  store.attachEntity(stamp.entity.id,dest(1));
  const region=copyRegion(query(),[tile(0,0),tile(1,0)]);
  assert.throws(()=>pasteRegion(query(),region,tile(4,0)),/超出/);
  const paste=pasteRegion(query(),region,tile(2,0));
  store.execute({label:paste.label,apply:d=>applyDraft(d,paste)});
  const read=(x:number)=>query().getContainerAt(dest(x)).entities[0];
  assert.notEqual(read(0).id,read(2).id);
  assert.equal(read(2).id,read(3).id);
  assert.notEqual(read(0).components[0].id,read(2).components[0].id);
  const erase=paintCells(query(),[tile(2,0)],shared,true,'擦除');
  store.execute({label:erase.label,apply:d=>applyDraft(d,erase)});
  assert.equal(read(2),undefined);assert.ok(read(3));assert.ok(read(0));
});

test('属性粘贴保留身份和目标 ID，不替换整个组件',()=>{
  const {query,store}=fixture();
  const draft=paintCells(query(),[tile(0,0),tile(1,0)],stamp,false,'画笔');
  store.execute({label:draft.label,apply:d=>applyDraft(d,draft)});
  const read=()=>query().getContainerAt(resolveSlot(query(),tile(0,0))).entities[0];
  const before=read();
  const plan=pasteProperties(query(),[tile(0,0)],stamp.entity,undefined,(_,to)=>({...to,initialFacing:'west'}));
  store.execute({label:plan.label,apply:d=>applyDraft(d,plan)});
  assert.equal(read().id,before.id);
  assert.deepEqual(read().components[0],{...before.components[0],initialFacing:'west'});
  store.undo();assert.deepEqual(read(),before);
});
