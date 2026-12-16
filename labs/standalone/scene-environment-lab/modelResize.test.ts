import test from 'node:test';
import assert from 'node:assert/strict';
import { resizeEdges, resizeModel, planModelSize, modelDimensions } from './modelResize.ts';

const bounds = { min: [-4,0,-2], max: [4,3,2], stride: [2,3,2] };
const base = { id:'tile', name:'Tile', modelPath:'tile.glb', position:[0,0,0] as const };
test('wall changes only the middle and moves its bottom-center pivot in parent coordinates', () => {
  const model = { ...base, array: { mode:'wall', anchor:'bottom', count:[6,1,1] }, rotation:[0, Math.PI/2,0], scaling:[2,1,1] } as const;
  const next = resizeModel(model, bounds, { axis:0,side:1 }, 2.2);
  assert.deepEqual(next.model.array?.count, [8,1,1]);
  assert.deepEqual(next.model.array?.tail,[.1,1,1]);
  assert.ok(Math.abs(next.model.position[2]+2.2)<1e-6);
  assert.equal(resizeModel(model,bounds,{axis:0,side:-1},-200).model.array?.count[0],3);
  assert.equal(model.array.count[0],6);
});
test('negative stride, corner, flat tile and count limit', () => {
  const model = { ...base, array: { count:[4,1,4] } } as const;
  const reversed = { ...bounds,stride:[-2,0,2] };
  assert.equal(resizeEdges(model,reversed).length,4);
  assert.equal(resizeModel(model,reversed,{axis:0,side:1},2).model.position[0],2);
  assert.equal(resizeModel(model,reversed,{axis:0,side:-1},2).model.position[0],0);
  assert.equal(resizeModel(model,reversed,{axis:2,side:1},1e6).model.array?.count[2],256);
  assert.equal(resizeModel({...model,array:{...model.array,anchor:'corner'}},reversed,{axis:0,side:-1},2).model.position[0],-2);
});
test('UV floors resize along X/Z with a fixed opposite edge and unchanged texture repetitions', () => {
  const model = { ...base, uvTile:{u:3,v:4}, scaling:[2,1,1] as const };
  assert.deepEqual(resizeEdges(model, bounds).map(e => e.axis), [0,0,2,2]);
  const resized = resizeModel(model, bounds, {axis:0,side:-1},2).model;
  assert.deepEqual(resized.scaling,[2.5,1,1]);
  assert.deepEqual(resized.position,[-2,0,0]);
  assert.equal(resized.uvTile,model.uvTile);
  const free = resizeModel({...model,grid:{step:[0,0,2]}},bounds,{axis:2,side:1},1.3).model;
  assert.deepEqual(free.scaling,[2,1,1.325]);
  assert.ok(Math.abs(free.position[2]-.65)<1e-10);
  assert.deepEqual(resizeEdges(base,bounds), []);
  const array = { ...model, array:{count:[2,1,2] as const} };
  const result = resizeModel(array,bounds,{axis:0,side:1},2);
  assert.deepEqual(result.model.uvTile,model.uvTile);
  assert.deepEqual(result.model.scaling,model.scaling);
});

test('size edits preserve UV repetitions and mirrored transforms', () => {
  const model = { ...base, scaling: [-2,1,2] as const, uvTile: {u:4,v:3} };
  const {next} = planModelSize(model,bounds,[12,undefined,6]);
  assert.deepEqual(modelDimensions(next,bounds), [12,3,6]);
  assert.deepEqual(next.scaling, [-1.5,1,1.5]);
  assert.equal(next.uvTile,model.uvTile);
  assert.equal(next.position,model.position);
});
test('size preserves cap widths and fits the last segment around the same anchor', () => {
  const model = {...base, array:{mode:'wall',count:[7,1,1],anchor:'bottom'}} as const;
  const wall = { min:[-5.2,0,-.1], max:[5.2,3,.1], stride:[2,0,0] };
  const {next,size} = planModelSize(model,wall,[8.7]);
  assert.deepEqual(next.array?.count,[7,1,1]);
  assert.deepEqual(next.array?.tail,[.15,1,1]);
  assert.ok(Math.abs(size[0]-8.7)<1e-6);
  assert.equal(next.position,model.position);
  assert.throws(()=>planModelSize(model,wall,[undefined,2]),/步长/);
});
test('size converts both dimensions together before checking the array budget', () => {
  const model = {...base, array:{mode:'nine',count:[6,1,5]}} as const;
  const panel = { min:[0,0,0], max:[12,0,10], stride:[2,0,2] };
  assert.deepEqual(planModelSize(model,panel,[16,undefined,5]).next.array?.count,[8,1,3]);
  assert.throws(()=>planModelSize(model,panel,[16,undefined,1]),/边框/);
  const partial = planModelSize(model,panel,[11.5,undefined,4.5]).next;
  assert.deepEqual(partial.array?.tail,[.75,1,.25]);
  const restored = planModelSize(partial,{...panel,max:[11.5,0,4.5]},[12,undefined,10]).next;
  assert.deepEqual(restored.array,model.array);
  assert.throws(()=>planModelSize(model,panel,[128,undefined,128]),/1024/);
  assert.throws(()=>planModelSize(model,panel,[0]),/尺寸/);
});

test('plain arrays and modules with an explicit step retain whole instances', () => {
  for (const array of [{count:[4,1,1]}, {mode:'wall',count:[4,1,1],step:[2,0,0]}] as const) {
    const plan = planModelSize({...base,array},bounds,[8.7]);
    assert.equal(plan.size[0],8);
    assert.equal(plan.next.array?.tail,undefined);
  }
});
