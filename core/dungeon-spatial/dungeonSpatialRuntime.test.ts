import test from 'node:test';
import assert from 'node:assert/strict';
import { createDungeonMapData } from '../map/dungeonMap.create.ts';
import { migrateDungeonMapToDocumentV2 } from '../map-document/dungeonMapDocument.migrate.ts';
import { createDungeonRuntime } from '../dungeon-runtime/dungeonRuntime.ts';
import { createDungeonRuntimeSaveState,applyDungeonRuntimeSaveState } from '../dungeon-runtime-save/dungeonRuntimeSave.ts';
import type { DungeonPlayerSpawnBinding } from '../dungeon-player-spawn';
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
    (doc.components['spatial-collider']??=[]).push({id:id+':collider',entityId:id,type:'spatial-collider',version:2,response:'block',openCorners:{northWest:true,northEast:true,southEast:true,southWest:true}});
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

test('a third-party display pose does not veto a valid takeover',()=>{
  const {engine,world}=spatialFixture();
  engine.requestMove({actorId:'box',direction:'south',durationSeconds:1,basePriority:1});
  engine.tick(.2);
  world.body('$dungeon-player')!.pose={x:2.5,y:2.4};
  assert.equal(engine.requestSwap('peer','box',0,1,true,{basePriority:10}).accepted,true);
  assert.equal(engine.movementReservationsByTile[23].has('box'),false);
});

test('single-tile corridor permits swap; sidestep is presentation only',()=>{
  const doc=createSpatialExampleDocument('narrow');
  const spawn={tilePosition:{x:1,y:2},worldPosition:[1,0,2]} as unknown as DungeonPlayerSpawnBinding;
  const runtime=createDungeonRuntime(doc,spawn),engine=runtime.movementResolver;
  const result=engine.requestSwap('box','peer',1);assert.equal(result.accepted,true);
  assert.deepEqual(engine.storage.groups!.get(result.actionId!)!.cells,[16,17]);
  engine.tick(.5);
  for(const id of ['box','peer']) {
    const body=runtime.traversal.body(id)!;assert.equal(body.pose.y,2);assert.ok(Math.abs(Math.abs(spatialPresentationPose(body).y-2)-.12)<1e-9);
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

test('push finishes its approach before the box moves and emits contact exactly once',()=>{
  const {engine,world}=spatialFixture();world.body('peer')!.enabled=false;
  let contacts=0;engine.subscribe(change=>{if(change.kind==='contact'&&change.actorId==='box')contacts++;});
  engine.requestPush('$dungeon-player','east',1);engine.tick(.45);
  assert.equal(world.body('box')!.pose.x,2);
  assert.equal(world.body('$dungeon-player')!.pose.x,1.45);
  engine.tick(.5);assert.equal(world.body('box')!.pose.x,2.5);
  assert.equal(world.body('$dungeon-player')!.pose.x,1.95);
  engine.tick(.5);assert.equal(contacts,1);
});

test('every forward push sample respects walking speed with different contact gaps, durations and world scales',()=>{
  for(const approach of [.05,.25,.75])for(const secondsPerTile of [.1,1,3])for(const direction of ['north','east','south','west'] as const) {
    const {engine,world}=spatialFixture();world.body('peer')!.enabled=false;
    const box=world.body('box')!,player=world.body('$dungeon-player')!;
    player.pushMotion={...player.pushMotion,pushApproachDistance:approach};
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
        peak=Math.max(peak,distance/dt);assert.ok(distance/dt<=limit+1e-7,`${direction}, approach=${approach}, seconds=${secondsPerTile}, speed=${distance/dt}, limit=${limit}`);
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

test('new third-party occupancy interrupts a running swap and clears the cosmetic pose',()=>{
  const {engine,world}=spatialFixture();const result=engine.requestSwap('box','peer',1);assert.equal(result.accepted,true);
  engine.tick(.1);
  world.moveActor('$dungeon-player',16,undefined,{ignoreDynamicOccupancy:true});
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

test('a visual overlap cannot obstruct an empty tile',()=>{
  const {world}=spatialFixture();
  world.body('box')!.pose={x:1,y:1};
  assert.deepEqual(world.landingBlockers(8,'$dungeon-player'),[]);
  assert.deepEqual(world.landingBlockers(16,'$dungeon-player'),['box']);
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
  assert.equal(definitions.bodies.find(b=>b.entityId==='door')!.anchor.kind,'side');
  store.undo();assert.equal(store.getDocument().entities.some(e=>e.id==='door'),false);store.redo();
  assert.equal(store.getDocument().entities.some(e=>e.id==='door'),true);
  const original={kind:'tile' as const,tileId:doc.grid.tileIds[16]},target={kind:'tile' as const,tileId:doc.grid.tileIds[23]};
  store.moveEntity('box',original,target);
  assert.deepEqual(compileSpatialDefinitions(store.getDocument()).bodies.find(b=>b.entityId==='box')!.anchor,target);
  const packed=encodeDungeonMapDocumentV3(store.getDocument()),restored=parseDungeonMapDocumentV3(packed);
  assert.equal(compileSpatialDefinitions(restored).bodies.find(b=>b.entityId==='box')!.id,'box:body');
});

test('public point blockers have an obstacle state and only block diagonals crossing that point', () => {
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
    ...colliderComponent.createDefault(), id: id + ':collider', entityId: id,
  });
  const runtime = createDungeonRuntime(doc, spawn, 'south');
  const world = runtime.traversal;
  const player = world.body('$dungeon-player')!;
  assert.deepEqual(runtime.obstacles.find(binding => binding.entity.id === id)?.placement,
    { kind: 'shared-point', sharedPointId: 'point:5,4', gridX: 5, gridY: 4 });
  assert.equal(runtime.obstacleStates.get(id), true);
  assert.deepEqual(world.inspectStep(player.id, 3 * doc.grid.width + 4, 'east').blockingEntityIds, []);
  assert.deepEqual(world.inspectStep(player.id, 3 * doc.grid.width + 4, 'south-east', {ignoreDirectionMode:true}).blockingEntityIds, [id]);
  runtime.obstacleStates.set(id, false);
  assert.deepEqual(world.inspectStep(player.id, 3 * doc.grid.width + 4, 'south-east', {ignoreDirectionMode:true}).blockingEntityIds, []);
});

test('V3 读取旧版碰撞组件时移除几何字段且保留原文件', () => {
  const packed = encodeDungeonMapDocumentV3(spatialFixture().doc);
  const rows = packed.components['spatial-collider'];
  for (const [i, row] of rows.entries()) {
    delete row.openCorners;
    Object.assign(row, {version: 1, footprint: i ? 'center' : 'full-tile', shape: 'box',
      halfWidth: 3, halfHeight: 3, radius: 2, offsetX: 1, offsetY: -1});
  }
  const migrated = parseDungeonMapDocumentV3(packed).components['spatial-collider'];
  for (const [i, row] of migrated.entries()) {
    assert.equal(row.version, 2);
    assert.deepEqual(Object.values(row.openCorners as object), Array(4).fill(i !== 0));
    for (const key of ['footprint','shape','radius','halfWidth','halfHeight','offsetX','offsetY']) assert.ok(!(key in row));
    assert.equal(rows[i].version, 1);
  }
});

test('斜向换位和普通移动共用交叉点预约，两种发起顺序都不能穿越', () => {
  for (const swapFirst of [true, false]) {
    const {world, engine} = spatialFixture();
    world.moveActor('peer', 24);
    world.moveActor('$dungeon-player', 17);
    world.body('box')!.movementProfileId = 'ground-eight-way';
    world.body('$dungeon-player')!.movementProfileId = 'ground-eight-way';
    const swap = () => engine.requestSwap('box', 'peer', 1);
    const move = () => engine.requestMove({actorId: '$dungeon-player', direction: 'south-west', durationSeconds: 1});
    if (swapFirst) {
      assert.equal(swap().accepted, true);
      assert.equal(move().blockedReason, 'reservation-conflict');
    } else {
      assert.equal(move().accepted, true);
      assert.equal(swap().reason, 'reservation-conflict');
    }
    engine.tick(1);
    assert.equal(world.body('box')!.tileIndex, swapFirst ? 24 : 16);
    assert.equal(world.body('$dungeon-player')!.tileIndex, swapFirst ? 17 : 23);
  }
});

test('同一侧格只检查与移动者碰撞层匹配且启用的阻挡组件', () => {
  const {world} = spatialFixture();
  const player = world.body('$dungeon-player')!;
  player.movementProfileId = 'ground-eight-way';
  const own = world.spatial.colliders.get(player.colliderIds[0])!;
  own.collisionMask = 1;
  const box = world.body('box')!;
  const other = world.spatial.colliders.get(box.colliderIds[0])!;
  const second = {...other, id: 'second', collisionLayer: 4, collisionMask: 0,
    openCorners: {...other.openCorners, northWest: false}};
  box.colliderIds.push(second.id);
  world.spatial.colliders.set(second.id, second);
  const inspect = () => world.inspectStep(player.id, 15, 'north-east').blockedReason;
  assert.equal(inspect(), undefined);
  second.collisionLayer = 1;
  assert.equal(inspect(), 'corner-blocked');
  second.enabled = false;
  assert.equal(inspect(), undefined);
  second.enabled = true;
  second.response = 'trigger';
  assert.equal(inspect(), undefined);
});

function multiBox(cells:{x:number;y:number}[], trigger=false) {
  const {doc,spawn} = spatialFixture();
  const rows = doc.components['spatial-collider'];
  rows[0].cells = cells;
  if (trigger) rows.push({...rows[0],id:'halo',response:'trigger',cells:[{x:-1,y:0},{x:1,y:0}]});
  const runtime = createDungeonRuntime(doc,spawn,'east');
  const world = runtime.traversal;
  world.body('peer')!.enabled = false;
  return {world,engine:runtime.movementResolver,runtime,spawn};
}

const square = [{x:0,y:0},{x:1,y:0},{x:0,y:1},{x:1,y:1}];

test('B2 空锚点、多组件重叠、局部阻挡和传送',()=>{
  const {world} = multiBox([{x:1,y:0},{x:0,y:-1}],true);
  assert.deepEqual(world.getStackAt(16),[]);
  assert.deepEqual(world.getStackAt(17),['box']);
  assert.deepEqual(world.landingBlockers(15,'$dungeon-player'),[]);
  assert.deepEqual(world.landingBlockers(17,'$dungeon-player'),['box']);
  assert.throws(()=>world.moveActor('box',20), /边界/);
  world.moveActor('box',25);
  assert.deepEqual(world.getStackAt(17),[]);
  assert.deepEqual(world.getOccupiedTiles('box').sort(),[18,24,26]);
  world.unregisterActor('box');
  for (const t of [18,24,26]) assert.deepEqual(world.getStackAt(t),[]);
});

test('B2 整体移动检查远端并原子迁移占用、释放全部预约',()=>{
  const {world,engine} = multiBox(square);
  world.registerActor({id:'stop',kind:'dynamic',tileIndex:25,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  assert.deepEqual(world.inspectStep('box',16,'east').blockingEntityIds,['stop']);
  assert.equal(engine.requestPush('$dungeon-player','east',1).accepted,false);
  world.unregisterActor('stop');
  const move=engine.requestMove({actorId:'box',direction:'east',durationSeconds:1});
  assert.ok(move.accepted);
  for(const t of [17,18,24,25]) assert.ok(engine.movementReservationsByTile[t].has('box'));
  engine.tick(.49);
  assert.deepEqual(world.getOccupiedTiles('box'),[16,17,23,24]);
  engine.tick(.02);
  assert.deepEqual(world.getOccupiedTiles('box'),[17,18,24,25]);
  for(const t of [17,18,24,25]) assert.equal(engine.movementReservationsByTile[t].has('box'),false);
  engine.tick(.49);
  assert.equal(world.inspectStep('box',19,'east').blockedReason,'map-boundary');
});

test('B2 玩家推动非锚点格后各走一格并恢复存档',()=>{
  const {world,engine,runtime,spawn}=multiBox([{x:0,y:1},{x:1,y:1}]);
  world.moveActor('box',9);
  assert.equal(engine.requestPush('$dungeon-player','east',1).accepted,true);
  engine.tick(2);
  assert.equal(world.body('box')!.tileIndex,10);
  assert.equal(world.body('$dungeon-player')!.tileIndex,16);
  assert.deepEqual(world.getOccupiedTiles('box'),[17,18]);
  const saved=createDungeonRuntimeSaveState('spatial-test',runtime,spawn)!;
  const fresh=multiBox([{x:0,y:1},{x:1,y:1}]);
  assert.deepEqual(applyDungeonRuntimeSaveState(fresh.runtime,saved,p=>[p.tileX,0,p.tileY]).warnings,[]);
  assert.deepEqual(fresh.world.getOccupiedTiles('box'),[17,18]);
  assert.deepEqual(fresh.world.getStackAt(10),[]);
});

test('B2 两个接触格各取顶层，保留独立目标锚点，接触同一个物体只推一次',()=>{
  for(const wide of [false,true]){
    const {world,engine}=multiBox([{x:0,y:0},{x:0,y:1}]);
    const peer=world.body('peer')!;
    peer.enabled=true; peer.pushable=true;
    if(wide){
      world.spatial.colliders.get(peer.colliderIds[0])!.cells=[{x:0,y:0},{x:0,y:1}];
      world.reindex(peer);
    } else world.registerActor({id:'second',kind:'agent',tileIndex:24,enabled:true,blocksMovement:true,movementProfileId:'ground'});
    const result=engine.requestPush('box','east',1);
    assert.ok(result.accepted,JSON.stringify(result));
    assert.equal(engine.storage.groups!.get(result.actionId!)!.members.length,wide?2:3);
    engine.tick(2);
    assert.equal(peer.tileIndex,18);
    assert.deepEqual(world.getStackAt(25),[wide?'peer':'second']);
    assert.deepEqual(world.getOccupiedTiles('box'),[17,24]);
  }
});

test('B2 非锚点经过的独立边也会阻止移动和寻路',()=>{
  const {doc,spawn}=spatialFixture();
  doc.components['spatial-collider'][0].cells=square;
  const store=new DungeonMapDocumentStore(doc);
  const side=doc.grid.sides.find(row=>row.tileId===doc.grid.tileIds[24]&&row.direction==='east')!;
  store.addEntityAt({kind:'side',sideId:side.id},{id:'wall',entityType:'obstacle',components:[bodyComponent.createDefault(),colliderComponent.createDefault()]});
  const world=createDungeonRuntime(store.getDocument(),spawn).traversal;
  world.body('peer')!.enabled=false;
  assert.deepEqual(world.inspectStep('box',16,'east').blockingEntityIds,['wall']);
  assert.equal(world.inspectStep('box',9,'east').blockedReason,undefined);
  assert.equal(world.inspectStep('box',23,'east').blockedReason,'movement-obstacle');
});

test('B2 动作预约覆盖远端、路径预约按实体去重，撤销不残留',()=>{
  const {engine,world}=multiBox(square);
  world.registerActor({id:'rival',kind:'agent',tileIndex:26,enabled:true,blocksMovement:true,movementProfileId:'ground'});
  world.replaceReservations('box',[16,17,18],1);
  assert.equal(world.reservationCount(25),1);
  world.clearReservations('box');
  assert.equal(world.reservationCount(25),0);
  assert.ok(engine.requestMove({actorId:'box',direction:'east',durationSeconds:1,basePriority:9}).accepted);
  assert.equal(engine.requestMove({actorId:'rival',direction:'west',durationSeconds:1}).blockedReason,'reservation-conflict');
  engine.tick(.2);
  world.moveActor('rival',25);
  engine.tick(2);
  assert.deepEqual(world.getOccupiedTiles('box'),[16,17,23,24]);
  for (const t of [17,18,24,25]) assert.equal(engine.movementReservationsByTile[t].has('box'),false);
});

test('B2 占用范围支持负坐标、撤销重做和 V3 往返，拒绝空列表、重复格及越界',()=>{
  const {doc}=spatialFixture();
  const store=new DungeonMapDocumentStore(doc);
  const cells=[{x:-1,y:0},{x:1,y:1}];
  store.updateComponent('box:collider',{cells});
  assert.ok(store.undo());
  assert.equal(store.getDocument().components['spatial-collider'][0].cells,undefined);
  assert.ok(store.redo());
  assert.deepEqual(parseDungeonMapDocumentV3(encodeDungeonMapDocumentV3(store.getDocument())).components['spatial-collider'][0].cells,cells);
  for(const invalid of [[],[{x:1,y:0},{x:1,y:0}],[{x:0.5,y:0}],[{x:-3,y:0}]])
    assert.throws(()=>store.updateComponent('box:collider',{cells:invalid}));
});
