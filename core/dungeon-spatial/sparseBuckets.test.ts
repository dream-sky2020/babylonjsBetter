import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { regularGrid } from '../map-document/dungeonMapDocument.regular.ts';
import { createDungeonRuntimeMap } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import { createDungeonTraversalWorld } from '../dungeon-traversal/index.ts';
import { createDungeonMovementResolver } from '../dungeon-movement/dungeonMovementResolver.ts';
import { bucketEntries, sparseOccupants, sparseReservations, peekBucket } from './sparseBuckets.ts';
import { indexSpatialBody } from './dungeonSpatialGeometry.ts';

test('百万格运行时只为占用和预约的空间分配记录，移动完成和注销后回收', () => {
  const document = parseDungeonMapDocumentV3({
    schemaVersion: 3, identity: {id:'large',name:'large',presetKey:'large'},
    grid: {width:1000,height:1000,topologyMode:'loop'}, entities:[],components:{},
  });
  const world = createDungeonTraversalWorld(createDungeonRuntimeMap(document));
  const movement = createDungeonMovementResolver(world);
  const occupied = () => [...bucketEntries(world.occupantIdsByTile)].map(([index]) => index);
  const reservations = () => [...bucketEntries(world.pathReservationsByTile)].map(([index]) => index);
  assert.equal(world.occupantIdsByTile.length,1_000_000);
  assert.equal(movement.movementReservationsByPoint.length,1_000_000);
  for (let i=0; i<100000; i++) {
    assert.equal(world.reservationCount(i),0);
    assert.equal(world.blockingOccupants(i).length,0);
  }
  assert.deepEqual(occupied(),[]);
  assert.deepEqual(reservations(),[]);
  world.registerActor({id:'a',kind:'agent',tileIndex:999999,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  assert.deepEqual(occupied(),[999999]);
  const body = world.body('a')!;
  const before = world.spatial.cellsByBody!.get(body.bodyId);
  indexSpatialBody(world.spatial,body);
  assert.equal(world.spatial.cellsByBody!.get(body.bodyId),before);
  world.replaceReservations('a',[999000,999001,999002],0);
  const retained = peekBucket(world.pathReservationsByTile,999001);
  world.replaceReservations('a',[999001,999003],0);
  assert.deepEqual(reservations(),[999001,999003]);
  assert.equal(peekBucket(world.pathReservationsByTile,999001),retained);
  assert.equal(retained?.get('a'),1);
  assert.equal(movement.requestMove({actorId:'a',direction:'east',durationSeconds:1}).accepted,true);
  assert.deepEqual(Object.keys(movement.debugSnapshot().movementReservationsByTile),['999000']);
  movement.advanceActor('a',1);
  assert.deepEqual(occupied(),[999000]);
  assert.deepEqual([...bucketEntries(movement.movementReservationsByTile)],[]);
  assert.deepEqual([...bucketEntries(movement.movementReservationsByPoint)],[]);
  world.unregisterActor('a');
  assert.deepEqual(occupied(),[]);
  assert.deepEqual(reservations(),[]);
  assert.equal(world.spatial.bodyIdsByCell?.size,0);
  assert.equal(world.spatial.cellsByBody?.size,0);
  assert.equal(regularGrid(document.grid)!.materialized.size,0);
});

test('兼容下标读写、多个持有者、清空与二次写入，空读不污染索引',()=>{
  const sets = sparseOccupants(10);
  const first = sets[5], other = sets[5];
  assert.equal(sets[-1],undefined);
  assert.equal(sets[10],undefined);
  first.add('a').add('b');
  assert.deepEqual([...other],['a','b']);
  assert.equal(other.delete('a'),true);
  assert.equal(first.has('b'),true);
  first.clear();
  assert.equal(peekBucket(sets,5),undefined);
  sets[5].add('c');
  assert.deepEqual([...first],['c']);
  const rows = sparseReservations<number>(10);
  assert.deepEqual([...rows[5]],[]);
  assert.deepEqual([...bucketEntries(rows)],[]);
  rows[9].set('a',1);
  rows[2].set('b',2);
  assert.deepEqual([...bucketEntries(rows)].map(([i])=>i),[2,9]);
  rows[9].delete('a');
  rows[2].clear();
  assert.deepEqual([...bucketEntries(rows)],[]);
});
