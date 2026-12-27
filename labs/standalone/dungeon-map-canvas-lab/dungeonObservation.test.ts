import assert from 'node:assert/strict';
import test from 'node:test';
import { createDungeonMapData } from '../../../core/map/dungeonMap.create.ts';
import { buildMarks, defaultOpacity, drawDetails, includeEntity, observationLabel, slotPosition } from './dungeonObservation.ts';

const box = { id:'box', entityType:'spatial-object', components:[
  { id:'hit', type:'spatial-collider', version:1, response:'block' },
  { id:'push', type:'spatial-interaction', version:1, onPlayerPush:'push', enabled:false },
] };

test('观察预设区分停用、碰撞与交互，不改写组件', () => {
  const before = structuredClone(box);
  assert.equal(includeEntity(box, 'collision', []), true);
  assert.equal(includeEntity(box, 'collision', ['object']), false);
  assert.equal(includeEntity(box, 'interaction', []), false);
  assert.equal(includeEntity(box, 'issues', []), true);
  assert.equal(observationLabel(box, 'collision', ''), '阻挡');
  assert.deepEqual(box, before);
});

test('传送标记读取目标预设与入口，缺失时可筛选', () => {
  const exit = { id:'gate', entityType:'dungeon-exit', components:[
    { id:'exit', type:'dungeon-exit', version:2, targetMapPresetKey:'garden', targetEntranceId:'north' },
  ] };
  assert.equal(observationLabel(exit, 'portal', ''), '→ garden / north');
  assert.equal(includeEntity(exit, 'issues', []), false);
  exit.components[0].targetEntranceId = '';
  assert.equal(includeEntity(exit, 'issues', []), true);
});

test('公用边与相邻格的投影中心一致', () => {
  const grid = { pitch:80, originX:16, originY:16, cols:4, rows:3 };
  const a = slotPosition({ mode:'shared', x:0,y:1,direction:'east' },grid,64,8);
  const b = slotPosition({ mode:'shared', x:1,y:1,direction:'west' },grid,64,8);
  assert.deepEqual(a,b);
  assert.deepEqual(slotPosition({ mode:'point', x:4,y:3 },grid,64,8),{ x:328, y:248 });
});

test('循环地图保留边界全部可视位置，内侧双向公用边仅标一次', () => {
  const map = createDungeonMapData({ id:'test', width:4, height:3, mode:'loop',
    createSharedPointData: () => ({ entities:[box] }), createSharedEdgeData: () => ({ entities:[box] }) });
  const {marks} = buildMarks(map);
  assert.equal(marks.filter(mark => mark.slot.mode === 'point').length, 5*4);
  assert.equal(marks.filter(mark => mark.slot.mode === 'shared').length, 5*3+4*4);
});

test('普通视图在所有缩放倍率下都不绘制额外标注', () => {
  const map = createDungeonMapData({ id:'test',width:2,height:2,mode:'bounded',createTileData:()=>({entities:[box]}) });
  const index = buildMarks(map);
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get() { throw new Error('普通视图不应调用标注绘制'); },
  });
  for (const preset of ['all','structure','entities'] as const) {
    for (const scale of [.05,.25,1,2,4,16]) {
      drawDetails(ctx,{x:80,y:80,width:800,height:600,scale,fit:false},
        {pitch:80,originX:16,originY:16,cols:2,rows:2},
        {cell:64,thickness:8,preset,hidden:[],opacity:defaultOpacity,index,entityLabel:type=>type,colors:{}});
    }
  }
});
