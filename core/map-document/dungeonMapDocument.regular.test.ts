import test from 'node:test';
import assert from 'node:assert/strict';
import { createDungeonMapData } from '../map/dungeonMap.create.ts';
import { migrateDungeonMapToDocumentV2 } from './dungeonMapDocument.migrate.ts';
import { editorDocument, regularGrid } from './dungeonMapDocument.regular.ts';
import { parseDungeonMapDocumentV3, encodeDungeonMapDocumentV3 } from './dungeonMapDocument.storageV3.ts';
import { DungeonMapDocumentStore } from './dungeonMapDocument.store.ts';
import { DungeonMapDocumentQuery } from './dungeonMapDocument.query.ts';
import { compileDungeonMapDocumentTopology } from './dungeonMapDocument.compile.ts';
import { createDungeonMapCanvasView } from '../ui/dungeon-map-canvas-view.ts';
import { spatialIndex } from '../ui/dungeonViewport.ts';
import { createDungeonRuntimeMap, getDungeonRuntimeNeighbor } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import { insertDungeonMapDocumentColumn } from './dungeonMapDocument.structureEdit.ts';
import { createDungeonMapDocumentDelta } from './dungeonMapDocument.delta.ts';

const identity = {id:'test', presetKey:'test', name:'test'};
function make(width:number,height:number,topologyMode='bounded') {
  return parseDungeonMapDocumentV3({schemaVersion:3,identity,grid:{width,height,topologyMode},entities:[],components:{}});
}

test('规则网格与显式拓扑的 ID、邻接、角、循环接缝及索引顺序完全一致',()=>{
  for (const mode of ['bounded','loop-horizontal','loop-vertical','loop'] as const) {
    for (let width=1;width<=5;width++) for (let height=1;height<=5;height++) {
      const map=createDungeonMapData({id:'test',width,height,mode});
      const explicit=migrateDungeonMapToDocumentV2({...identity,map}).document;
      const implicit=make(width,height,mode);
      const a=compileDungeonMapDocumentTopology(explicit), b=compileDungeonMapDocumentTopology(implicit);
      for (const key of ['neighborTileIndices','sideIndices','edgeIndices','pointIndices','sideIds','edgeIds','pointIds'] as const)
        assert.deepEqual(b[key],a[key]);
      const r=regularGrid(implicit.grid)!;
      explicit.grid.edges.forEach(({id},i)=>assert.equal(r.edgeIndex(id),i));
      explicit.grid.sides.forEach(({id},i)=>assert.equal(r.sideIndex(id),i));
      explicit.grid.points.forEach(({id},i)=>assert.equal(r.pointIndex(id),i));
      assert.deepEqual(structuredClone(implicit.grid),explicit.grid);
    }
  }
});

test('百万格局部读写、运行时查邻格、撤销、增量比较和 V3 保存均无需构建全图表',()=>{
  const base=make(1000,1000,'loop');
  const r=regularGrid(base.grid)!;
  const store=new DungeonMapDocumentStore(editorDocument(base));
  store.addEntityAt({kind:'tile',tileId:'tile:999,999'},{id:'box',entityType:'tile',components:[]});
  store.undo();store.redo();
  const current=store.getDocument();
  assert.equal(regularGrid(current.grid),r);
  assert.deepEqual(Object.keys(current.grid).sort(),['height','topologyMode','width']);
  const q=new DungeonMapDocumentQuery(current);
  assert.equal(q.getNeighborTileId('tile:999,999','east'),'tile:0,999');
  assert.equal(q.getEdge('tile:0,0','north')?.id,'shared:0,0:north');
  assert.equal(q.indexes.edgeById.has('shared-boundary:0,0:north'),false);
  assert.equal(q.indexes.tileIndexById.has('tile:1000,0'),false);
  assert.equal(q.indexes.sideById.has('tile:01,0:east'),false);
  const view=createDungeonMapCanvasView(current);
  assert.equal(view.tiles.length,1000000);
  assert.equal(view.tiles[999999].data?.entities[0].id,'box');
  const range=spatialIndex(view)({x0:998,y0:998,x1:1000,y1:1000});
  assert.equal(range.edges.length,12);
  assert.equal(range.points.length,9);
  assert.equal(range.points.at(-1)?.id,'point:0,0');
  const runtime=createDungeonRuntimeMap(current);
  assert.deepEqual(getDungeonRuntimeNeighbor(runtime,{tileX:0,tileY:0},'west'),{tileX:999,tileY:0});
  assert.equal(createDungeonMapDocumentDelta('test',base,current)?.changes.grid,undefined);
  const saved=encodeDungeonMapDocumentV3(current);
  assert.equal(saved.entities[0].id,'box');
  assert.equal(r.materialized.size,0);
});

test('插入列后沿用显式 ID，重新保存 V3 时挂载跟随原来的格子',()=>{
  const store=new DungeonMapDocumentStore(make(3,2));
  store.addEntityAt({kind:'tile',tileId:'tile:1,1'},{id:'box',entityType:'tile',components:[]});
  const edited=insertDungeonMapDocumentColumn(store.getDocument(),1).document;
  assert.equal(regularGrid(edited.grid),undefined);
  const q=new DungeonMapDocumentQuery(parseDungeonMapDocumentV3(encodeDungeonMapDocumentV3(edited)));
  assert.equal(q.getEntitiesAt({kind:'tile',tileId:'tile:2,1'})[0]?.id,'box');
});

test('编辑器同版本共享索引，修改属性复用挂载，跨位置移动与撤销不会污染旧索引',()=>{
  const store=new DungeonMapDocumentStore(make(5,3));
  const at=(x:number)=>({kind:'tile' as const,tileId:'tile:'+x+',0'});
  store.addEntityAt(at(0),{id:'a',entityType:'tile',components:[]});
  store.addEntityAt(at(1),{id:'b',entityType:'tile',components:[]});
  store.attachEntity('a',at(2));
  const query=()=>new DungeonMapDocumentQuery(store.getDocument());
  const initial=query();
  assert.equal(initial.indexes,query().indexes);
  store.updateEntity('a',{name:'updated'});
  const renamed=query();
  assert.equal(renamed.indexes.entityIdsBySpatialTarget,initial.indexes.entityIdsBySpatialTarget);
  assert.equal(renamed.indexes.attached,initial.indexes.attached);
  store.moveEntity('a',at(0),at(3));
  assert.equal(store.getDocument().components['spatial-attachment'][1],renamed.document.components['spatial-attachment'][1]);
  assert.equal(query().getEntitiesAt(at(0)).length,0);
  assert.equal(query().getEntitiesAt(at(3))[0].name,'updated');
  assert.equal(query().getEntitiesAt(at(2))[0].id,'a');
  assert.equal(renamed.getEntitiesAt(at(0))[0].id,'a');
  store.undo();
  assert.equal(query().getEntitiesAt(at(0))[0].id,'a');
  assert.equal(query().getEntitiesAt(at(3)).length,0);
  store.redo();
  store.removeEntityAt(at(3),'a');
  assert.equal(query().getEntitiesAt(at(2))[0].id,'a');
  assert.deepEqual([...query().indexes.attached.tiles].sort(),[1,2]);
});

test('分行挂载时合并重复目标，保留其他位置直到最后一次删除', () => {
  const store = new DungeonMapDocumentStore(make(5, 3));
  const at = (x: number) => ({ kind: 'tile' as const, tileId: 'tile:' + x + ',0' });
  store.addEntityAt(at(0), { id: 'shared', entityType: 'tile', components: [] });
  const base = store.getDocument();
  const rows = base.components['spatial-attachment'];
  const split = new DungeonMapDocumentStore({ ...base, components: {
    ...base.components, 'spatial-attachment': [...rows, { ...rows[0], id: 'second', targets: [at(1)] }],
  } });
  assert.equal(split.attachEntity('shared', at(1)), false);
  split.moveEntity('shared', at(0), at(1));
  assert.equal(split.getDocument().components['spatial-attachment'].length, 1);
  split.undo();
  split.removeEntityAt(at(0), 'shared');
  assert.equal(new DungeonMapDocumentQuery(split.getDocument()).getEntitiesAt(at(1))[0].id, 'shared');
  split.removeEntityAt(at(1), 'shared');
  assert.equal(split.getDocument().entities.some(e => e.id === 'shared'), false);
});
