import test from 'node:test';
import assert from 'node:assert/strict';
import { createDungeonMapData } from '../map/dungeonMap.create.ts';
import { migrateDungeonMapToDocumentV2 } from '../map-document/dungeonMapDocument.migrate.ts';
import { createDungeonRuntime } from '../dungeon-runtime/dungeonRuntime.ts';
import { createDungeonRuntimeSaveState,applyDungeonRuntimeSaveState } from '../dungeon-runtime-save/dungeonRuntimeSave.ts';
import type { DungeonPlayerSpawnBinding } from '../dungeon-player-spawn';
import { indexSpatialBody,sweepSpatialBody } from './dungeonSpatialGeometry.ts';
import { spatialPresentationPose } from './dungeonSpatialState.ts';
import { createSpatialExampleDocument } from './dungeonSpatialExample.ts';
import { DungeonMapDocumentStore } from '../map-document/dungeonMapDocument.store.ts';
import { componentDefinition as bodyComponent } from '../entity/components/spatial-body.component.ts';
import { componentDefinition as colliderComponent } from '../entity/components/spatial-collider.component.ts';
import { compileSpatialDefinitions } from './dungeonSpatialDefinition.ts';
import { encodeDungeonMapDocumentV3, parseDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { startDungeonPlayerTurn, inspectDungeonPlayerMovement, updateDungeonPlayerMovement } from '../dungeon-player-movement/dungeonPlayerMovement.ts';

export function spatialFixture(width=7,height=5) {
  const doc=migrateDungeonMapToDocumentV2({presetKey:'spatial-test',name:'空间动作',map:createDungeonMapData({id:'spatial-test',width,height})}).document;
  for(const [id,x,y,pushable] of [['box',2,2,true],['peer',3,2,false]] as const) {
    doc.entities.push({id,entityType:'spatial-object',name:id});
    (doc.components['spatial-attachment']??=[]).push({id:id+':attachment',entityId:id,type:'spatial-attachment',version:1,targets:[{kind:'tile',tileId:doc.grid.tileIds[y*width+x]}]});
    (doc.components['spatial-body']??=[]).push({id:id+':body',entityId:id,type:'spatial-body',version:1,activeByDefault:true,mobility:'movable',pushable,initialFacing:'east',movementProfileId:'ground'});
    (doc.components['spatial-collider']??=[]).push({id:id+':collider',entityId:id,type:'spatial-collider',version:1,response:'block',footprint:'center',shape:'disc',radius:.25,halfWidth:.5,halfHeight:.5,offsetX:0,offsetY:0});
  }
  const spawn={tilePosition:{x:1,y:2},worldPosition:[1,0,2]} as unknown as DungeonPlayerSpawnBinding;
  const runtime=createDungeonRuntime(doc,spawn,'east');runtime.movementResolver.externallyDriven=true;
  return {doc,runtime,spawn,engine:runtime.movementResolver,world:runtime.traversal};
}

test('new map, editable multi-collider data and runtime share one spatial record and identity',()=>{
  const {doc,world,runtime}=spatialFixture();
  const box=world.body('box')!;assert.equal(world.spatial.bodies.get('box:body'),box);assert.equal(world.actors.get('box'),box);
  runtime.obstacleStates.set('box',false);assert.equal(box.enabled,false);assert.equal(world.inspectStep('$dungeon-player',15,'east').blockedReason,undefined);
  runtime.obstacleStates.set('box',true);assert.equal(world.inspectStep('$dungeon-player',15,'east').blockedReason,'movement-obstacle');
  assert.equal(doc.components['movement-obstacle'],undefined);
});

test('push reserves both participants, updates continuous poses and commits the whole set before observers',()=>{
  const {world,engine}=spatialFixture();world.body('peer')!.enabled=false;
  const box=world.body('box')!,player=world.body('$dungeon-player')!;
  let observations=0;const off=world.subscribe(c=>{if(c.kind==='actor-moved'){observations++;assert.equal(player.tileIndex,16);assert.equal(box.tileIndex,17);}});
  const result=engine.requestPush(player.id,'east',1);assert.equal(result.accepted,true);
  assert.equal(engine.requestMove({actorId:'peer',direction:'west',durationSeconds:1}).accepted,false);
  engine.tick(.1);assert.equal(box.pose.x,2);assert.ok(player.pose.x>1);assert.equal(player.tileIndex,15);
  engine.tick(.65);assert.equal(observations,2);assert.equal(player.tileIndex,16);assert.equal(box.tileIndex,17);
  engine.tick(.75);assert.equal(player.pose.x,2);assert.equal(box.pose.x,3);
  assert.equal(engine.storage.groups!.get(result.actionId!)!.status,'completed');off();
});

test('swap crosses directly with a small cosmetic sidestep and commits both anchors only at completion',()=>{
  const {world,engine}=spatialFixture();
  const a=world.body('box')!,b=world.body('peer')!;
  const result=engine.requestSwap(a.id,b.id,1);assert.equal(result.accepted,true);
  let commits=0;world.subscribe(change=>{if(change.kind==='actor-moved'){commits++;assert.equal(a.tileIndex,17);assert.equal(b.tileIndex,16);}});
  engine.tick(.25);assert.equal(a.pose.y,2);assert.equal(b.pose.y,2);assert.ok(a.pose.x>2);assert.ok(b.pose.x<3);
  assert.ok(spatialPresentationPose(a).y>2);assert.ok(spatialPresentationPose(b).y<2);
  assert.ok(Math.abs(spatialPresentationPose(a).y-2)<=.12);assert.equal(a.tileIndex,16);
  engine.tick(.25);assert.ok(Math.abs(a.pose.x-2.5)<1e-9);assert.ok(Math.abs(b.pose.x-2.5)<1e-9);
  assert.equal(a.tileIndex,16);assert.equal(b.tileIndex,17);assert.equal(commits,0);
  engine.tick(.5);assert.deepEqual(a.pose,{x:3,y:2});assert.deepEqual(b.pose,{x:2,y:2});
  assert.equal(a.tileIndex,17);assert.equal(b.tileIndex,16);assert.equal(commits,2);assert.equal(a.presentationOffset,undefined);
});

test('higher-priority swap takes over an uncommitted move from its current visual pose',()=>{
  const {engine,world}=spatialFixture();
  const box=world.body('box')!,peer=world.body('peer')!;
  const old=engine.requestMove({actorId:'box',direction:'south',durationSeconds:1,basePriority:1});
  assert.equal(old.accepted,true);
  engine.tick(.2);
  const atTakeover={...box.pose};
  const changes:Array<{kind:string;requestId?:string}>=[];
  engine.subscribe(change=>{if(change.actorId==='box')changes.push(change);});
  const result=engine.requestSwap('peer','box',0,1,true,{basePriority:10});
  assert.equal(result.accepted,true);
  assert.deepEqual(box.pose,atTakeover);
  assert.equal(engine.getActiveRequest('box'),undefined);
  assert.equal(engine.movementReservationsByTile[23].size,0);
  assert.ok(changes.some(change=>change.kind==='superseded'&&change.requestId===old.request?.id));
  assert.equal(box.tileIndex,16);
  const group=engine.storage.groups!.get(result.actionId!)!;
  assert.ok(group.members[0].swapStartDelay!>0);
  engine.tick(group.members[0].swapStartDelay!/2);
  assert.deepEqual(peer.pose,{x:3,y:2});
  assert.ok(box.pose.x>atTakeover.x);
  engine.tick(group.duration);
  assert.equal(box.tileIndex,17);
  assert.equal(peer.tileIndex,16);
  assert.ok(!changes.some(change=>change.kind==='completed'&&change.requestId===old.request?.id));
});

test('higher-priority swap preserves a committed move anchor and preflight failure leaves it running',()=>{
  const {engine,world}=spatialFixture();
  world.registerActor({id:'initiator',kind:'dynamic',tileIndex:24,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  const box=world.body('box')!,initiator=world.body('initiator')!;
  const old=engine.requestMove({actorId:'box',direction:'south',durationSeconds:1,basePriority:2});
  assert.equal(old.accepted,true);
  engine.tick(.6);
  assert.equal(box.tileIndex,23);
  const visual={...box.pose};
  assert.equal(engine.requestSwap('initiator','box',0,1,true,{basePriority:2}).reason,'priority-conflict');
  assert.equal(engine.getActiveRequest('box')?.id,old.request?.id);
  const changes:Array<{kind:string;wasCommitted?:boolean}>=[];
  engine.subscribe(change=>{if(change.actorId==='box')changes.push(change);});
  const swap=engine.requestSwap('initiator','box',0,1,true,{basePriority:10});
  assert.equal(swap.accepted,true);
  assert.deepEqual(box.pose,visual);
  assert.equal(box.tileIndex,23);
  assert.ok(changes.some(change=>change.kind==='superseded'&&change.wasCommitted));
  engine.tick(swap.durationSeconds!);
  assert.equal(box.tileIndex,24);
  assert.equal(initiator.tileIndex,23);
});

test('blocked takeover leaves the old move and its reservation intact',()=>{
  const {engine,world}=spatialFixture();
  const old=engine.requestMove({actorId:'box',direction:'south',durationSeconds:1,basePriority:1});
  engine.tick(.2);
  world.registerActor({id:'new-blocker',kind:'dynamic',tileIndex:23,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  const blocker=world.body('new-blocker')!;
  blocker.pose={x:2.5,y:2.4};indexSpatialBody(world.spatial,blocker);
  const before={...world.body('box')!.pose};
  const rejected=engine.requestSwap('peer','box',0,1,true,{basePriority:10});
  assert.equal(rejected.accepted,false);
  assert.equal(rejected.reason,'trajectory-blocked');
  assert.deepEqual(world.body('box')!.pose,before);
  assert.equal(engine.getActiveRequest('box')?.id,old.request?.id);
  assert.equal(engine.movementReservationsByTile[23].get('box'),old.request?.id);
});

test('single-tile corridor permits swap; tight walls reduce cosmetic sidestep to zero without changing colliders',()=>{
  const doc=createSpatialExampleDocument('narrow');
  for(const collider of doc.components['spatial-collider']??[])if(collider.entityId.startsWith('wall:'))collider.halfHeight=.74;
  const spawn={tilePosition:{x:1,y:2},worldPosition:[1,0,2]} as unknown as DungeonPlayerSpawnBinding;
  const runtime=createDungeonRuntime(doc,spawn),engine=runtime.movementResolver;
  const result=engine.requestSwap('box','peer',1);assert.equal(result.accepted,true);
  assert.deepEqual(engine.storage.groups!.get(result.actionId!)!.cells,[16,17]);
  engine.tick(.5);
  for(const id of ['box','peer']) {
    const body=runtime.traversal.body(id)!;assert.equal(body.pose.y,2);assert.equal(spatialPresentationPose(body).y,2);
    assert.equal(body.blocksMovement,true);assert.equal(body.tileIndex,id==='box'?16:17);
  }
  engine.tick(.5);assert.equal(runtime.traversal.body('box')!.tileIndex,17);
});

test('2D zero-offset swap stays straight and its two cells reject third-party entry',()=>{
  const {engine,world}=spatialFixture();engine.swapPresentationOffset=0;
  world.registerActor({id:'third',kind:'dynamic',tileIndex:9,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  const swap=engine.requestSwap('box','peer');assert.equal(swap.accepted,true);
  assert.equal(swap.durationSeconds,.6);
  assert.equal(engine.requestMove({actorId:'third',direction:'south',durationSeconds:1,ignoreDynamicOccupancy:true,checkStaticObstacles:false}).blockedReason,'reservation-conflict');
  engine.tick(swap.durationSeconds!/2);assert.equal(spatialPresentationPose(world.body('box')!).y,2);assert.equal(world.body('box')!.tileIndex,16);
  engine.tick(swap.durationSeconds!/2);assert.equal(world.body('box')!.tileIndex,17);
});

test('a boundary between neighbours prevents a direct swap',()=>{
  const {doc,spawn}=spatialFixture();const store=new DungeonMapDocumentStore(doc);
  const side=doc.grid.sides.find(row=>row.tileId===doc.grid.tileIds[16]&&row.direction==='east')!;
  store.addEntityAt({kind:'side',sideId:side.id},{id:'wall-between',entityType:'obstacle',components:[bodyComponent.createDefault(),colliderComponent.createDefault()]});
  const runtime=createDungeonRuntime(store.getDocument(),spawn);
  const result=runtime.movementResolver.requestSwap('box','peer');
  assert.equal(result.accepted,false);assert.ok(result.blockingEntityIds.includes('wall-between'));
  assert.equal(runtime.traversal.body('box')!.tileIndex,16);
});

test('group participants cannot start independent moves or turns before the group finishes',()=>{
  const {engine,world,runtime}=spatialFixture();world.body('peer')!.enabled=false;
  assert.equal(engine.requestPush('$dungeon-player','east',1).accepted,true);
  assert.equal(engine.hasActiveRequests,true);assert.equal(engine.isBusy('box'),true);
  assert.equal(startDungeonPlayerTurn(runtime,'left').blockedReason,'movement-in-progress');
  assert.equal(inspectDungeonPlayerMovement(runtime,'south').blockedReason,'movement-in-progress');
  assert.equal(engine.requestMove({actorId:'box',direction:'south',durationSeconds:1}).blockedReason,'movement-in-progress');
  engine.tick(1.5);assert.equal(engine.hasActiveRequests,false);assert.equal(runtime.playerMovement,null);
});

test('push reaches collider contact before the box moves and emits contact exactly once',()=>{
  const {engine,world}=spatialFixture();world.body('peer')!.enabled=false;
  let contacts=0;engine.subscribe(change=>{if(change.kind==='contact'&&change.actorId==='box')contacts++;});
  engine.requestPush('$dungeon-player','east',1);engine.tick(.5);
  assert.equal(world.body('box')!.pose.x,2);
  assert.equal(world.body('$dungeon-player')!.pose.x,1.5);
  engine.tick(.5);assert.equal(world.body('box')!.pose.x,2.5);
  assert.equal(world.body('$dungeon-player')!.pose.x,2);
  engine.tick(.5);assert.equal(contacts,1);
});

test('every forward push sample respects walking speed with different contact gaps, durations and world scales',()=>{
  for(const radius of [.05,.25,.75])for(const secondsPerTile of [.1,1,3])for(const direction of ['north','east','south','west'] as const) {
    const {engine,world}=spatialFixture();world.body('peer')!.enabled=false;
    const box=world.body('box')!,player=world.body('$dungeon-player')!;
    world.spatial.colliders.get(box.colliderIds[0])!.radius=radius;indexSpatialBody(world.spatial,box);
    const dx=direction==='east'?1:direction==='west'?-1:0,dy=direction==='south'?1:direction==='north'?-1:0;
    world.moveActor(player.id,(2-dy)*7+2-dx);
    engine.worldPositionFor=(x,y)=>[x*6,0,y*10];engine.projectBody(player);engine.projectBody(box);
    const result=engine.requestPush(player.id,direction,secondsPerTile);assert.equal(result.accepted,true);
    const group=engine.storage.groups!.get(result.actionId!)!,start={...player.pose};
    const dt=group.duration/120,limit=(dx?6:10)/secondsPerTile;
    let peak=0;
    for(let i=0;i<121;i++) {
      const before=[player,box].map(body=>[...body.worldPosition!]);engine.tick(dt);
      [player,box].forEach((body,index)=>{
        const distance=Math.hypot(...body.worldPosition!.map((value,axis)=>value-before[index][axis]));
        peak=Math.max(peak,distance/dt);assert.ok(distance/dt<=limit+1e-7,`${direction}, radius=${radius}, seconds=${secondsPerTile}, speed=${distance/dt}, limit=${limit}`);
      });
      const progress=(player.pose.x-start.x)*dx+(player.pose.y-start.y)*dy;
      assert.ok(progress>=-1e-9&&progress<=1+1e-9,'Player overshot the final tile');
    }
    assert.equal(group.status,'completed');assert.ok(peak>0);assert.equal(player.pose.x,start.x+dx);assert.equal(player.pose.y,start.y+dy);
  }
});

test('push cancellation before and after commit respects the same walking-speed limit during recovery',()=>{
  for(const elapsed of [.3,.9]) {
    const {engine,world}=spatialFixture();world.body('peer')!.enabled=false;
    const result=engine.requestPush('$dungeon-player','east',2);assert.equal(result.accepted,true);
    const group=engine.storage.groups!.get(result.actionId!)!;engine.tick(elapsed*2);engine.cancelGroup(group.id);
    const bodies=[world.body('$dungeon-player')!,world.body('box')!];
    const dt=group.duration/100;
    for(let i=0;i<101;i++) {
      const before=bodies.map(body=>({...body.pose}));engine.tick(dt);
      bodies.forEach((body,index)=>assert.ok(Math.hypot(body.pose.x-before[index].x,body.pose.y-before[index].y)/dt<=.5+1e-7));
    }
    assert.equal(group.status,'cancelled');
  }
});

test('large frame processes completion rules before a continued intent uses the remaining time',()=>{
  const {engine,world}=spatialFixture();world.body('box')!.enabled=false;world.body('peer')!.enabled=false;
  const seen:string[]=[];let steps=0;
  const start=()=>engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:.5});
  start();engine.tick(1.25,()=>{
    if(engine.samples.get('$dungeon-player')?.completed){seen.push(`rule:${++steps}`);if(steps<3){seen.push('continue');start();}}
  });
  assert.deepEqual(seen,['rule:1','continue','rule:2','continue']);
  assert.equal(world.body('$dungeon-player')!.tileIndex,18);
  assert.equal(engine.getActiveRequest('$dungeon-player')!.elapsedSeconds,.25);
  assert.equal(world.body('$dungeon-player')!.pose.x,3.5);
});

test('pause prevents both initial projection and continuation after a completed cooperative action',()=>{
  const {engine}=spatialFixture();let projects=0,ready=false;
  engine.tick(1,()=>projects++,()=>ready);assert.equal(projects,0);assert.equal(engine.storage.simulationSeconds,0);
  ready=true;engine.requestSwap('box','peer',1);
  engine.subscribeGroupCompleted(()=>{ready=false;});
  engine.tick(2,()=>projects++,()=>ready);
  assert.equal(engine.storage.simulationSeconds,1);assert.equal(projects,1);
});

test('zero-duration requests complete once and loop seam poses use the neighbouring periodic image',()=>{
  const doc=migrateDungeonMapToDocumentV2({presetKey:'loop',name:'loop',map:createDungeonMapData({id:'loop',width:7,height:5,mode:'loop-horizontal'})}).document;
  const runtime=createDungeonRuntime(doc,{tilePosition:{x:6,y:2},worldPosition:[6,0,2]} as unknown as DungeonPlayerSpawnBinding,'east');
  const engine=runtime.movementResolver;engine.externallyDriven=true;let completed=0;
  engine.subscribe(change=>{if(change.kind==='completed')completed++;});
  engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:1});engine.tick(.5);
  assert.equal(runtime.traversal.body('$dungeon-player')!.pose.x,6.5);
  engine.tick(.5);assert.equal(runtime.playerPosition.tileX,0);assert.equal(runtime.traversal.body('$dungeon-player')!.pose.x,0);
  engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:0});engine.tick(0);engine.tick(.1);
  assert.equal(completed,2);assert.equal(runtime.playerPosition.tileX,1);
});

test('rotation completion splits a large frame before a new physical intent begins',()=>{
  const {engine,runtime,world}=spatialFixture();world.body('box')!.enabled=false;world.body('peer')!.enabled=false;
  startDungeonPlayerTurn(runtime,'left',{turnTimingMode:'seconds-per-turn',turnSecondsPerAction:.25});
  let began=false;
  engine.tick(.5,delta=>{
    const result=updateDungeonPlayerMovement(runtime,delta);
    if(result.completed&&!began){began=true;engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:1});}
  });
  assert.equal(began,true);assert.equal(engine.getActiveRequest('$dungeon-player')!.elapsedSeconds,.25);
  assert.equal(world.body('$dungeon-player')!.pose.x,1.25);
});

test('third-party geometry on the direct path rejects a swap without changing any position',()=>{
  const {world,engine}=spatialFixture();const b=world.body('$dungeon-player')!;
  b.pose={x:2.5,y:2};indexSpatialBody(world.spatial,b);
  const result=engine.requestSwap('box','peer');assert.equal(result.accepted,false);assert.equal(result.reason,'trajectory-blocked');
  assert.deepEqual(world.body('box')!.pose,{x:2,y:2});assert.equal(engine.storage.groups!.size,0);
});

test('new third-party geometry interrupts a running swap and recovery clears the cosmetic pose',()=>{
  const {engine,world}=spatialFixture();const result=engine.requestSwap('box','peer',1);assert.equal(result.accepted,true);
  engine.tick(.1);
  world.registerActor({id:'intruder',kind:'dynamic',tileIndex:10,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  const intruder=world.body('intruder')!;world.spatial.colliders.get(intruder.colliderIds[0])!.radius=.1;
  intruder.pose={x:2.5,y:2};indexSpatialBody(world.spatial,intruder);
  engine.tick(.4);assert.equal(engine.storage.groups!.get(result.actionId!)!.recovering,true);
  engine.tick(.25);assert.equal(engine.storage.groups!.get(result.actionId!)!.status,'cancelled');
  assert.equal(world.body('box')!.tileIndex,16);assert.equal(world.body('peer')!.tileIndex,17);
  assert.equal(world.body('box')!.presentationOffset,undefined);
});

test('swap cancellation at any in-flight point returns continuously to original anchors and clears cosmetic offsets',()=>{
  for(const elapsed of [.1,.7]){
    const {engine,world}=spatialFixture();const result=engine.requestSwap('box','peer',1);assert.equal(result.accepted,true);
    engine.tick(elapsed);const before={...world.body('box')!.pose};engine.cancelGroup(result.actionId!);
    const visualBefore=spatialPresentationPose(world.body('box')!);engine.tick(0);
    assert.deepEqual(spatialPresentationPose(world.body('box')!),visualBefore);
    assert.deepEqual(world.body('box')!.pose,before);
    engine.tick(engine.storage.groups!.get(result.actionId!)!.duration);
    assert.equal(world.body('box')!.tileIndex,16);
    assert.deepEqual(world.body('box')!.pose,{x:2,y:2});assert.equal(world.body('box')!.presentationOffset,undefined);
    assert.equal(engine.storage.groups!.get(result.actionId!)!.status,'cancelled');
    assert.equal(engine.storage.groups!.get(result.actionId!)!.committed,false);
  }
});

test('swap recovery preserves the initiator walking-speed cap including the fading sidestep',()=>{
  const {engine,world}=spatialFixture();
  engine.worldPositionFor=(x,y)=>[x*6,0,y*11];
  const bodies=[world.body('box')!,world.body('peer')!];bodies.forEach(body=>engine.projectBody(body));
  const result=engine.requestSwap('box','peer',.05,1.5);assert.equal(result.accepted,true);
  engine.tick(result.durationSeconds!*.7);engine.cancelGroup(result.actionId!);
  const recovery=engine.storage.groups!.get(result.actionId!)!;
  const dt=recovery.duration/100,limit=6/1.5;
  for(let i=0;i<100;i++) {
    const before=bodies.map(body=>[...body.worldPosition!]);engine.tick(dt);
    bodies.forEach((body,index)=>assert.ok(Math.hypot(...body.worldPosition!.map((value,axis)=>value-before[index][axis]))/dt<=limit+1e-7));
  }
  engine.tick(1e-9);
  assert.equal(recovery.status,'cancelled');
  assert.deepEqual(bodies.map(body=>body.presentationOffset),[undefined,undefined]);
});

test('winner advances alongside rollback and the engine advances every actor once per boundary',()=>{
  const {engine,world}=spatialFixture();world.body('box')!.enabled=false;world.body('peer')!.enabled=false;
  world.registerActor({id:'rival',kind:'dynamic',tileIndex:17,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:1,basePriority:0});engine.tick(.2);
  engine.requestMove({actorId:'rival',direction:'west',durationSeconds:1,basePriority:2000});
  engine.tick(.1,dt=>{engine.advanceActor('rival',dt);engine.advanceActor('rival',dt);});
  assert.equal(engine.getActiveRequest('rival')!.elapsedSeconds,.1);
  assert.ok(world.body('$dungeon-player')!.pose.x<1.2);
  engine.tick(.2);assert.ok(Math.abs(engine.getActiveRequest('rival')!.elapsedSeconds-.3)<1e-9);
});

test('a committed move releases its old tile without interrupting either ordinary movement animation',()=>{
  for (const followerKind of ['player','agent'] as const) {
    const {engine,world}=spatialFixture();
    const leader=world.body('box')!;
    world.body('peer')!.enabled=false;
    const collider=world.spatial.colliders.get(leader.colliderIds[0])!;
    collider.shape='box';collider.halfWidth=.5;collider.halfHeight=.5;
    indexSpatialBody(world.spatial,leader);
    if (followerKind==='agent') world.registerActor({id:'follower',kind:'agent',tileIndex:9,
      enabled:true,blocksMovement:true,movementProfileId:'ground'});
    const followerId=followerKind==='player'?'$dungeon-player':'follower';
    const direction=followerKind==='player'?'east':'south';
    assert.equal(engine.requestMove({actorId:leader.id,direction:'east',durationSeconds:1,basePriority:1}).accepted,true);
    assert.equal(engine.requestMove({actorId:followerId,direction,durationSeconds:.2,basePriority:10}).blockedReason,'movement-obstacle');
    engine.tick(.6);
    assert.equal(leader.tileIndex,17);
    assert.ok(leader.pose.x>2.5&&leader.pose.x<3);
    const originalPose=leader.pose.x;
    assert.equal(engine.requestMove({actorId:followerId,direction,durationSeconds:.2,basePriority:10}).accepted,true);
    engine.tick(.1);
    assert.equal(world.body(followerId)!.tileIndex,16);
    assert.equal(engine.getActiveRequest(leader.id)?.state,'forward-after-commit');
    assert.ok(leader.pose.x>originalPose);
    engine.tick(.1);
    assert.equal(engine.getActiveRequest(followerId),undefined);
    assert.equal(world.body(followerId)!.pose.x,2);
    assert.equal(engine.getActiveRequest(leader.id)?.state,'forward-after-commit');
    engine.tick(.2);
    assert.equal(engine.getActiveRequest(leader.id),undefined);
    assert.deepEqual(leader.pose,{x:3,y:2});
  }
});

test('the released tile is available to a request made synchronously from the commit event',()=>{
  const {engine,world}=spatialFixture();
  world.body('peer')!.enabled=false;
  const leader=world.body('box')!;
  const collider=world.spatial.colliders.get(leader.colliderIds[0])!;
  collider.shape='box';collider.halfWidth=.5;collider.halfHeight=.5;
  indexSpatialBody(world.spatial,leader);
  let accepted=false;
  world.subscribe(change=>{
    if(change.kind==='actor-moved'&&change.actorId===leader.id)
      accepted=engine.requestMove({actorId:'$dungeon-player',direction:'east',durationSeconds:.2}).accepted;
  });
  assert.equal(engine.requestMove({actorId:leader.id,direction:'east',durationSeconds:1}).accepted,true);
  engine.tick(.5);
  assert.equal(accepted,true);
  engine.tick(.2);
  assert.equal(world.body('$dungeon-player')!.tileIndex,16);
  assert.equal(engine.getActiveRequest(leader.id)?.state,'forward-after-commit');
  engine.tick(.3);
  assert.equal(engine.getActiveRequest(leader.id),undefined);
  assert.deepEqual(leader.pose,{x:3,y:2});
});

test('safe v2 snapshot restores a whole mid-swap to committed anchors and accepts old v1 saves',()=>{
  const {engine,runtime,spawn}=spatialFixture();engine.requestSwap('box','peer',1);engine.tick(.6);
  runtime.traversal.body('peer')!.facing='north-east';
  const saved=createDungeonRuntimeSaveState('spatial-test',runtime,spawn)!;assert.equal(saved.version,2);
  const fresh=spatialFixture();applyDungeonRuntimeSaveState(fresh.runtime,saved,p=>[p.tileX,0,p.tileY]);
  assert.equal(fresh.world.body('box')!.tileIndex,16);assert.deepEqual(fresh.world.body('box')!.pose,{x:2,y:2});
  assert.equal(fresh.world.body('peer')!.tileIndex,17);assert.equal(fresh.engine.storage.groups!.size,0);
  assert.equal(fresh.world.body('peer')!.presentationOffset,undefined);
  assert.equal(fresh.world.body('peer')!.facing,'north-east');
  assert.doesNotThrow(()=>applyDungeonRuntimeSaveState(fresh.runtime,{version:1,dungeonPresetKey:'spatial-test',playerFacing:'north'},p=>[p.tileX,0,p.tileY]));
});

test('swept geometry catches a thin third-party collider between endpoints',()=>{
  const {world}=spatialFixture();const player=world.body('$dungeon-player')!,box=world.body('box')!;
  box.pose={x:2.2,y:2};indexSpatialBody(world.spatial,box);
  assert.deepEqual(sweepSpatialBody(world.spatial,player,{x:1,y:2},{x:3,y:2}),['box','peer']);
});

test('restore validates player and other bodies together and clears in-flight tracks',()=>{
  const {engine,runtime,spawn}=spatialFixture();
  assert.equal(engine.requestSwap('$dungeon-player','box',1).accepted,true);engine.tick(1);
  const saved=createDungeonRuntimeSaveState('spatial-test',runtime,spawn)!;
  const fresh=spatialFixture();fresh.engine.requestSwap('box','peer',1);fresh.engine.tick(.2);
  const result=applyDungeonRuntimeSaveState(fresh.runtime,saved,p=>[p.tileX,0,p.tileY]);
  assert.deepEqual(result.warnings,[]);assert.equal(fresh.world.body('box')!.tileIndex,15);
  assert.equal(fresh.runtime.playerPosition.tileX,2);assert.equal(fresh.engine.hasActiveRequests,false);
  assert.equal(fresh.engine.storage.groups!.size,0);
  fresh.engine.tick(1);assert.equal(fresh.world.body('box')!.tileIndex,15);
  const corrupt=structuredClone(saved);corrupt.bodies![0].tileX=corrupt.playerPosition!.tileX;
  const clean=spatialFixture();const rejected=applyDungeonRuntimeSaveState(clean.runtime,corrupt,p=>[p.tileX,0,p.tileY]);
  assert.ok(rejected.warnings.length);assert.equal(clean.runtime.playerPosition.tileX,1);
  assert.equal(clean.world.body('box')!.tileIndex,16);
});

test('editor creates a boundary body, moves a tile body, and preserves identities through undo, redo and storage',()=>{
  const {doc}=spatialFixture();const store=new DungeonMapDocumentStore(doc);
  const entity={id:'door',entityType:'obstacle',components:[bodyComponent.createDefault(),colliderComponent.createDefault()]};
  store.addEntityAt({kind:'side',sideId:doc.grid.sides[0].id},entity);
  let definitions=compileSpatialDefinitions(store.getDocument());assert.deepEqual(definitions.issues,[]);
  assert.equal(definitions.bodies.find(b=>b.entityId==='door')!.colliders[0].shape,'boundary');
  store.undo();assert.equal(store.getDocument().entities.some(e=>e.id==='door'),false);store.redo();
  assert.equal(store.getDocument().entities.some(e=>e.id==='door'),true);
  const original={kind:'tile' as const,tileId:doc.grid.tileIds[16]},target={kind:'tile' as const,tileId:doc.grid.tileIds[23]};
  store.moveEntity('box',original,target);
  assert.deepEqual(compileSpatialDefinitions(store.getDocument()).bodies.find(b=>b.entityId==='box')!.anchor,target);
  const packed=encodeDungeonMapDocumentV3(store.getDocument()),restored=parseDungeonMapDocumentV3(packed);
  assert.equal(compileSpatialDefinitions(restored).bodies.find(b=>b.entityId==='box')!.id,'box:body');
});

test('public point blockers have an obstacle state while their collision stays on the swept path', () => {
  const { doc, spawn } = spatialFixture();
  const id = 'corner-post';
  doc.entities.push({ id, entityType: 'spatial-object', name: 'Corner post' });
  (doc.components['spatial-attachment'] ??= []).push({
    id: id + ':attachment', entityId: id, type: 'spatial-attachment', version: 1,
    targets: [{ kind: 'point', pointId: 'point:5,4' }],
  });
  (doc.components['spatial-body'] ??= []).push({
    ...bodyComponent.createDefault(), id: id + ':body', entityId: id,
  });
  (doc.components['spatial-collider'] ??= []).push({
    ...colliderComponent.createDefault(), id: id + ':collider', entityId: id, shape: 'point',
  });
  const runtime = createDungeonRuntime(doc, spawn, 'south');
  const world = runtime.traversal;
  const player = world.body('$dungeon-player')!;
  const from = { x: 4, y: 3 }, to = { x: 5, y: 4 };
  assert.deepEqual(runtime.obstacles.find(binding => binding.entity.id === id)?.placement,
    { kind: 'shared-point', sharedPointId: 'point:5,4', gridX: 5, gridY: 4 });
  assert.equal(runtime.obstacleStates.get(id), true);
  assert.deepEqual(world.inspectStep(player.id, 3 * doc.grid.width + 4, 'east').blockingEntityIds, []);
  assert.deepEqual(sweepSpatialBody(world.spatial, player, from, to), [id]);
  runtime.obstacleStates.set(id, false);
  assert.deepEqual(sweepSpatialBody(world.spatial, player, from, to), []);
});
