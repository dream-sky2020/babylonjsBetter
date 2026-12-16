import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshBuilder, NullEngine, Scene, SubMesh, TransformNode } from '@babylonjs/core';
import { createModelArray } from '../../../core/scene/createModelArray.ts';

test('arrays measure a normalized corner pivot, center, step and clean up failed loads', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const create = async () => {
    const root = new TransformNode('tile', scene);
    const profile = new TransformNode('profile', scene);
    profile.parent = root;
    profile.scaling.x = 2;
    const mesh = MeshBuilder.CreateBox('floor', { size: 1 }, scene);
    mesh.parent = profile;
    mesh.position.set(.5, 0, -.5);
    return { root, meshes: [mesh], transformNodes: [profile], skeletons: [], animationGroups: [], dispose: () => root.dispose() };
  };
  try {
    const array = await createModelArray(scene, { count: [3, 1, 2], anchor: 'center', gap: [.5, 0, 0] }, create);
    assert.equal(array.meshes.length, 6);
    const { min, max } = array.root.getHierarchyBoundingVectors();
    assert.deepEqual(min.asArray(), [-3.5, -.5, -1]);
    assert.deepEqual(max.asArray(), [3.5, .5, 1]);
    array.dispose();
    const manual = await createModelArray(scene, { count: [1, 2, 1], step: [0, -3, 0] }, create);
    assert.equal(manual.meshes[1].parent.parent.position.y, -3);
    manual.dispose();
    await assert.rejects(createModelArray(scene, { count: [3, 1, 1] }, i => i === 2 ? Promise.reject(Error('stop')) : create()), /stop/);
    assert.equal(scene.meshes.length + scene.transformNodes.length, 0);
  } finally { scene.dispose(); engine.dispose(); }
});

test('three-part walls keep native cap sizes and nine-slice repeats only the correct slots', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const create = async (_, sourcePath = 'center') => {
    const root = new TransformNode(sourcePath, scene);
    const mesh = MeshBuilder.CreateBox('module', { width: sourcePath === 'post' ? .5 : 2, height: 3, depth: 2 }, scene);
    mesh.parent = root;
    mesh.position.set(1, 1.5, 1);
    return { root, sourcePath, meshes: [mesh], transformNodes: [], skeletons: [], animationGroups: [], dispose: () => root.dispose() };
  };
  try {
    const wall = await createModelArray(scene, { mode: 'wall', count: [5,1,1], anchor: 'bottom', parts: { left: 'post', right: 'post' } }, create);
    const { min, max } = wall.root.getHierarchyBoundingVectors();
    assert.deepEqual(min.asArray(), [-3.5, 0, -1]);
    assert.deepEqual(max.asArray(), [3.5, 3, 1]);
    assert.equal(wall.meshes.filter(m => m.parent.name === 'post').length, 2);
    wall.dispose();
    const short = await createModelArray(scene, { mode:'wall', count:[5,1,1], tail:[.25,1,1], anchor:'corner', parts:{left:'post',right:'post'} }, create);
    assert.equal(short.root.getHierarchyBoundingVectors().max.x,5.5);
    assert.ok(short.meshes.filter(m=>m.parent.name==='post').every(m=>m.parent.scaling.x===1));
    short.dispose();
    const slots = ['left','right','near','far','nearLeft','nearRight','farLeft','farRight'];
    const array = await createModelArray(scene, { mode: 'nine', count: [6,1,5], anchor: 'corner', parts: Object.fromEntries(slots.map(k => [k,k])) }, create);
    assert.deepEqual(array.root.getHierarchyBoundingVectors().min.asArray(), [0,0,0]);
    assert.deepEqual([...slots,'center'].map(key => array.meshes.filter(m => m.parent.name === key).length), [3,3,4,4,1,1,1,1,12]);
    array.dispose();
    assert.equal(scene.meshes.length + scene.transformNodes.length, 0);
  } finally { scene.dispose(); engine.dispose(); }
});

test('a two-triangle rug splits across UV seams, retains its cached source and fixed borders', async () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const source = MeshBuilder.CreateGround('rug', { width:10, height:6 }, scene);
  const create = async () => {
    const root = new TransformNode('instance', scene);
    const mesh = source.clone('rug-copy',root);
    return {root, meshes:[mesh], skeletons:[], animationGroups:[], transformNodes:[],dispose:()=>root.dispose()};
  };
  try {
    for (const fill of ['repeat','stretch']) for (const partial of [false,true]) {
      const entity = await createModelArray(scene,{mode:'slice',count:[5,1,4],anchor:'bottom',fill,tail:partial?[.5,1,.25]:undefined,
        borders:{left:10,right:20,near:25,far:25}},create);
      const {min,max}=entity.root.getHierarchyBoundingVectors();
      const w=partial?20.5:24, d=partial?6.75:9;
      assert.deepEqual(min.asArray(),[-w/2,0,-d/2]);
      assert.deepEqual(max.asArray(),[w/2,0,d/2]);
      const mesh = entity.meshes[0];
      const pos = mesh.getVerticesData('position'), uv = mesh.getVerticesData('uv');
      assert.equal(uv.length/2,pos.length/3);
      assert.equal(source.getTotalIndices(),6);
      assert.notEqual(mesh.geometry,source.geometry);
      const seams = new Set();
      for(let i=0;i<pos.length;i+=3) {
        if(Math.abs(pos[i]+4)<1e-5) assert.ok(Math.abs(uv[2*i/3]-.1)<1e-5);
        if(Math.abs(pos[i]-3)<1e-5) seams.add(uv[2*i/3].toFixed(2));
      }
      if(fill==='repeat') assert.deepEqual([...seams].sort(),['0.10','0.80']);
      const idx = mesh.getIndices();
      let area=0;
      for(let k=0;k<idx.length;k+=3) {
        const [a,b,c]=[idx[k]*3,idx[k+1]*3,idx[k+2]*3];
        area+=Math.abs((pos[b]-pos[a])*(pos[c+2]-pos[a+2])-(pos[c]-pos[a])*(pos[b+2]-pos[a+2]))/2;
      }
      assert.ok(Math.abs(area-w*d)<.001);
      entity.dispose();
      assert.equal(scene.meshes.length,1);
    }
  } finally { scene.dispose(); engine.dispose(); }
});

test('slicing a solid retains side faces, thickness, material ranges and transformed mesh coordinates', async () => {
  const engine = new NullEngine(), scene = new Scene(engine);
  try {
    const entity = await createModelArray(scene, { mode: 'slice', count: [4,1,4], anchor:'corner' }, async () => {
      const root = new TransformNode('solid', scene);
      const box = MeshBuilder.CreateBox('slab',{width:2,height:.5,depth:4},scene);
      box.rotation.y = Math.PI/2;
      box.position.set(8,1,3);
      box.parent = root;
      box.releaseSubMeshes();
      SubMesh.CreateFromIndices(0,0,24,box);
      SubMesh.CreateFromIndices(1,24,12,box);
      return {root, meshes:[box], skeletons:[], animationGroups:[], transformNodes:[],dispose:()=>root.dispose()};
    });
    const {min,max}=entity.root.getHierarchyBoundingVectors();
    assert.ok(min.length()<1e-5);
    assert.ok(Math.abs(max.x-6.4)<1e-5 && Math.abs(max.z-3.2)<1e-5 && Math.abs(max.y-.5)<1e-5);
    const mesh=entity.meshes[0];
    assert.deepEqual(mesh.subMeshes.map(s=>s.materialIndex),[0,1]);
    assert.equal(mesh.subMeshes.reduce((sum,s)=>sum+s.indexCount,0),mesh.getTotalIndices());
    assert.ok(mesh.subMeshes.every(s=>s.indexCount>0));
    const idx=mesh.getIndices(),positions=mesh.getVerticesData('position');
    let area=0;
    for(let i=0;i<idx.length;i+=3) {
      const [a,b,c]=[0,1,2].map(k=>positions.slice(idx[i+k]*3,idx[i+k]*3+3));
      const u=b.map((n,k)=>n-a[k]),v=c.map((n,k)=>n-a[k]);
      area+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
    }
    assert.ok(Math.abs(area-2*(6.4*3.2+.5*(6.4+3.2)))<1e-4);
    entity.dispose();
  } finally { scene.dispose(); engine.dispose(); }
});
