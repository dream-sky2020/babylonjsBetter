import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createDungeonMapData } from '../map/dungeonMap.create.ts';
import { migrateDungeonMapToDocumentV2 } from '../map-document/dungeonMapDocument.migrate.ts';
import { DungeonMapDocumentStore } from '../map-document/dungeonMapDocument.store.ts';
import { encodeDungeonMapDocumentV3, parseDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { createDungeonMapDocumentDelta, applyDungeonMapDocumentDelta } from '../map-document/dungeonMapDocument.delta.ts';
import { componentDefinition as interaction, type PlayerGuideDirections } from '../entity/components/spatial-interaction.component.ts';
import { createSpatialExampleDocument } from './dungeonSpatialExample.ts';
import { compileSpatialDefinitions } from './dungeonSpatialDefinition.ts';
import { createDungeonRuntime, setDungeonRuntimePlayerPosition } from '../dungeon-runtime/dungeonRuntime.ts';
import { DUNGEON_DIAGONAL_MOVEMENT_DIRECTIONS, getDungeonMovementDirectionVector, type DungeonDiagonalDirection } from '../dungeon-movement/dungeonMovement.direction.ts';
import type { DungeonMapDocumentV2 } from '../map-document/dungeonMapDocument.types.ts';
import type { DungeonPlayerSpawnBinding } from '../dungeon-player-spawn';
import { startDungeonPlayerMovement, updateDungeonPlayerMovement, type DungeonPlayerMovementAttemptResolution } from '../dungeon-player-movement/dungeonPlayerMovement.ts';
import { DungeonPlayerSystem } from '../dungeon-player-movement/dungeonPlayerSystem.ts';
import { DungeonPlayerStepEvents } from '../dungeon-player-movement/dungeonPlayerStepEvents.ts';
import { componentDefinition as bodyComponent } from '../entity/components/spatial-body.component.ts';
import { componentDefinition as colliderComponent } from '../entity/components/spatial-collider.component.ts';

const options = { movementTimingMode: 'seconds-per-tile' as const, movementSecondsPerTile: 1,
  resolveWorldPosition: (p: { tileX: number; tileY: number }) => [p.tileX, 0, p.tileY] as const };

function fixture(response?: 'block' | 'push' | 'swap', disabled = false) {
  const doc = createSpatialExampleDocument('push');
  if (response) doc.components['spatial-interaction'] = [{ ...interaction.createDefault(),
    id: 'box:interaction', entityId: 'box', onPlayerPush: response, enabled: !disabled }];
  const spawn = { tilePosition: { x: 1, y: 2 }, worldPosition: [1, 0, 2] } as unknown as DungeonPlayerSpawnBinding;
  const runtime = createDungeonRuntime(doc, spawn, 'east');
  runtime.movementResolver.externallyDriven = true;
  return { doc, runtime, engine: runtime.movementResolver };
}

function diagonalFixture(direction: DungeonDiagonalDirection) {
  const setup = fixture('swap');
  const world = setup.runtime.traversal, vector = getDungeonMovementDirectionVector(direction);
  world.body('peer')!.enabled = false;
  world.setActorMovementProfile('$dungeon-player', 'ground-eight-way');
  const from = { tileX: 2 - vector.x, tileY: 2 - vector.y };
  setDungeonRuntimePlayerPosition(setup.runtime, from);
  setup.runtime.playerWorldPosition = [from.tileX, 0, from.tileY];
  return { ...setup, world, from };
}

test('one movement attempt carries its ID from contact to the final outcome', () => {
  for (const [response, claim, expected] of [
    ['swap', true, 'claimed'], ['swap', false, 'swap-started'], ['push', false, 'push-started'], ['block', false, 'blocked'],
  ] as const) {
    const { runtime } = fixture(response);
    let contactId = 0;
    const outcomes: string[] = [];
    startDungeonPlayerMovement(runtime, 'east', {
      ...options,
      onBlockedAttempt(inspection, id) {
        assert.deepEqual(inspection.blockedObstacleIds, ['box']);
        contactId = id;
        return claim;
      },
      onMovementAttemptResolved(attempt) {
        assert.equal(attempt.attemptId, contactId);
        outcomes.push(attempt.outcome);
        if (expected === 'push-started' || expected === 'swap-started') {
          assert.equal(attempt.contactResponse?.kind, response);
          assert.deepEqual(attempt.contactResponse?.entityIds, ['box']);
          assert.deepEqual(attempt.contactResponse?.candidateTo, { tileX: response === 'push' ? 3 : 1, tileY: 2 });
        }
      },
    });
    assert.ok(contactId > 0);
    assert.deepEqual(outcomes, [expected]);
  }
});

for (const direction of DUNGEON_DIAGONAL_MOVEMENT_DIRECTIONS) {
  test(`eight-way player swaps ${direction} with a four-way target and commits both anchors together`, () => {
    const { runtime, engine, world, from } = diagonalFixture(direction);
    const originalIndex = from.tileY * runtime.map.width + from.tileX;
    let steps = 0;
    const events = new DungeonPlayerStepEvents(), system = new DungeonPlayerSystem(runtime, 1, events);
    events.subscribe('diagonal-swap', 100, () => { steps++; });
    const result = system.move(direction, options);
    assert.equal(result.actionKind, 'swap');
    assert.equal(runtime.playerMovement, null);
    assert.ok(Math.abs(result.actionDurationSeconds! - Math.SQRT2) < 1e-9);
    engine.tick(result.actionDurationSeconds! / 2);
    assert.equal(world.body('$dungeon-player')!.tileIndex, originalIndex);
    assert.equal(world.body('box')!.tileIndex, 16);
    engine.tick(result.actionDurationSeconds! / 2);
    assert.deepEqual(runtime.playerPosition, { tileX: 2, tileY: 2 });
    assert.equal(world.body('box')!.tileIndex, originalIndex);
    assert.equal(world.body('box')!.movementProfileId, 'ground');
    assert.equal(steps, 1);
  });
}

test('diagonal swap still rejects four-way initiators, distant targets, corner blockers and third occupants', () => {
  const fourWay = diagonalFixture('south-east');
  fourWay.world.setActorMovementProfile('$dungeon-player', 'ground');
  assert.equal(fourWay.engine.requestSwap('$dungeon-player', 'box').reason, 'direction-not-supported');
  const distant = fixture('swap');
  distant.runtime.traversal.moveActor('box', 18);
  assert.equal(distant.engine.requestSwap('$dungeon-player', 'box').reason, 'swap-needs-neighbours');
  for (const tileIndex of [9, 16]) {
    const setup = diagonalFixture('south-east');
    setup.world.registerActor({ id: 'blocker', kind: 'agent', tileIndex, enabled: true,
      blocksMovement: true, openCorners: {northWest:false,northEast:false,southEast:false,southWest:false}, movementProfileId: 'ground' });
    assert.equal(setup.engine.requestSwap('$dungeon-player', 'box').accepted, false);
    assert.equal(startDungeonPlayerMovement(setup.runtime, 'south-east', options).actionKind, undefined);
    assert.equal(setup.engine.storage.groups!.size, 0);
  }
});

test('diagonal swaps cannot cross a wall at the corner', () => {
  const setup = diagonalFixture('south-east'), store = new DungeonMapDocumentStore(setup.doc);
  const side = setup.doc.grid.sides.find(row => row.tileId === setup.doc.grid.tileIds[8] && row.direction === 'east')!;
  store.addEntityAt({ kind: 'side', sideId: side.id }, { id: 'corner-wall', entityType: 'obstacle',
    components: [bodyComponent.createDefault(), colliderComponent.createDefault()] });
  const spawn = { tilePosition: { x: 1, y: 1 }, worldPosition: [1, 0, 1] } as unknown as DungeonPlayerSpawnBinding;
  const runtime = createDungeonRuntime(store.getDocument(), spawn);
  runtime.traversal.setActorMovementProfile('$dungeon-player', 'ground-eight-way');
  const result = runtime.movementResolver.requestSwap('$dungeon-player', 'box');
  assert.equal(result.accepted, false);
  assert.ok(result.blockingEntityIds.includes('corner-wall'));
  assert.equal(runtime.movementResolver.storage.groups!.size, 0);
});

test('diagonal swaps retain priority takeover and cancellation recovery', () => {
  for (const cancel of [false, true]) {
    const { runtime, world, engine, from } = diagonalFixture('south-east');
    const old = engine.requestMove({ actorId: 'box', direction: 'east', durationSeconds: 1, basePriority: 2 });
    assert.equal(old.accepted, true);
    engine.tick(.2);
    const pose = { ...world.body('box')!.pose };
    const result = startDungeonPlayerMovement(runtime, 'south-east', options);
    assert.equal(result.actionKind, 'swap');
    assert.deepEqual(world.body('box')!.pose, pose);
    assert.equal(engine.getActiveRequest('box'), undefined);
    engine.tick(result.actionDurationSeconds! / 3);
    if (cancel) engine.cancelGroup(result.actionId!);
    engine.tick(engine.storage.groups!.get(result.actionId!)!.duration);
    assert.deepEqual(runtime.playerPosition, cancel ? from : { tileX: 2, tileY: 2 });
    assert.deepEqual(world.body('box')!.logicalPosition, cancel ? { tileX: 2, tileY: 2 } : from);
    assert.equal(world.body('box')!.presentationOffset, undefined);
    assert.equal(engine.isBusy('$dungeon-player'), false);
  }
});

test('interaction component is optional, unique, validated and editable through map history, delta and v3', () => {
  assert.equal(interaction.createDefault().onPlayerPush, 'block');
  assert.deepEqual(interaction.fields[0].options?.map(option => option.value), ['block', 'swap', 'push', 'guide']);
  assert.ok(interaction.allowedEntityTypes?.includes('spatial-object'));
  assert.equal(interaction.allowMultiple, false);
  const { doc } = fixture();
  const store = new DungeonMapDocumentStore(doc);
  store.addComponent({ ...interaction.createDefault(), id: 'interaction', entityId: 'box' });
  store.updateComponent('interaction', { onPlayerPush: 'push' });
  assert.equal(compileSpatialDefinitions(store.getDocument()).bodies.find(body => body.entityId === 'box')!.interaction!.onPlayerPush, 'push');
  store.undo();assert.equal(store.getDocument().components['spatial-interaction'][0].onPlayerPush, 'block');
  store.redo();
  const edited = store.getDocument();
  const restored = parseDungeonMapDocumentV3(encodeDungeonMapDocumentV3(edited));
  assert.deepEqual(restored.components['spatial-interaction'], edited.components['spatial-interaction']);
  const delta = createDungeonMapDocumentDelta('spatial-example', doc, edited)!;
  assert.deepEqual(applyDungeonMapDocumentDelta(doc, delta).components['spatial-interaction'], edited.components['spatial-interaction']);
});

test('invalid interaction values, duplicate components, missing bodies and incompatible capabilities are rejected', () => {
  const { doc } = fixture('push');
  const row = doc.components['spatial-interaction'][0];
  for (const patch of [{ onPlayerPush: 'unknown' }, { onPlayerPush: 'push-or-swap' }, { version: 2 }]) {
    const candidate = structuredClone(doc);Object.assign(candidate.components['spatial-interaction'][0], patch);
    assert.ok(compileSpatialDefinitions(candidate).issues.length);
  }
  doc.components['spatial-interaction'].push({ ...row, id: 'duplicate' });
  assert.ok(compileSpatialDefinitions(doc).issues.some(issue => issue.message.includes('只能有一个')));
  doc.components['spatial-interaction'].pop();
  const body = doc.components['spatial-body'].find(body => body.entityId === 'box')!;
  body.pushable = false;
  assert.ok(compileSpatialDefinitions(doc).issues.some(issue => issue.message.includes('允许推动')));
  row.onPlayerPush = 'swap';assert.deepEqual(compileSpatialDefinitions(doc).issues, []);
  body.mobility = 'fixed';assert.ok(compileSpatialDefinitions(doc).issues.some(issue => issue.message.includes('可移动')));
  row.enabled = false;assert.deepEqual(compileSpatialDefinitions(doc).issues, []);
  const bare = migrateDungeonMapToDocumentV2({ presetKey: 'bare', name: 'bare', map: createDungeonMapData({ id: 'bare', width: 2, height: 2 }) }).document;
  bare.entities.push({ id: 'bare', entityType: 'spatial-object' });
  bare.components['spatial-interaction'] = [{ ...interaction.createDefault(), entityId: 'bare' }];
  assert.ok(compileSpatialDefinitions(bare).issues.some(issue => issue.message.includes('缺少所属 Body')));
});

test('walking into configured objects submits a push or swap, with atomic occupancy and no ordinary bump track', () => {
  for (const response of ['push', 'swap'] as const) {
    const { runtime, engine } = fixture(response);
    const result = startDungeonPlayerMovement(runtime, 'east', {...options,swapDurationSeconds:1});
    assert.equal(result.started, true);assert.equal(result.actionKind, response);
    assert.equal(runtime.playerMovement, null);assert.equal(engine.activeRequests.size, 0);
    assert.equal(startDungeonPlayerMovement(runtime, 'east', options).blockedReason, 'movement-in-progress');
    engine.tick(result.actionDurationSeconds!/2);assert.equal(runtime.playerPosition.tileX, response === 'push' ? 2 : 1);
    assert.equal(runtime.traversal.body('box')!.logicalPosition.tileX, response === 'push' ? 3 : 2);
    engine.tick(result.actionDurationSeconds!/2);assert.equal(engine.isBusy('$dungeon-player'), false);assert.equal(runtime.playerPosition.tileX,2);
    assert.equal(runtime.traversal.body('box')!.logicalPosition.tileX,response === 'push'?3:1);
  }
});

test('absent, blocked or disabled responses retain blocked movement; existing interceptors retain priority', () => {
  for (const [response, disabled] of [[undefined, false], ['block', false], ['push', true]] as const) {
    const { runtime, engine } = fixture(response, disabled);
    const result = startDungeonPlayerMovement(runtime, 'east', options);
    assert.equal(result.blockedReason, 'movement-obstacle');assert.equal(runtime.playerMovement!.kind, 'blocked');
    assert.equal(engine.storage.groups!.size, 0);
  }
  const { runtime, engine } = fixture('push');
  const result = startDungeonPlayerMovement(runtime, 'east', { ...options, onBlockedAttempt: () => true });
  assert.equal(result.handled, true);assert.equal(engine.storage.groups!.size, 0);
});

test('a busy or higher-priority swap target reports refusal without a false bump animation', () => {
  const busy = fixture('swap');
  busy.engine.storage.tracks!.set('box', { kind: 'turn', durationSeconds: 1 });
  const refused = startDungeonPlayerMovement(busy.runtime, 'east', options);
  assert.equal(refused.started, false);
  assert.equal(refused.interactionFailure?.reason, 'movement-in-progress');
  assert.equal(busy.runtime.playerMovement, null);

  const priority = fixture('swap');
  const old = priority.engine.requestMove({ actorId: 'box', direction: 'south', durationSeconds: 1, basePriority: 2000 });
  assert.equal(old.accepted, true);
  const lower = startDungeonPlayerMovement(priority.runtime, 'east', options);
  assert.equal(lower.started, false);
  assert.equal(lower.interactionFailure?.reason, 'priority-conflict');
  assert.equal(priority.runtime.playerMovement, null);
  assert.equal(priority.engine.getActiveRequest('box')?.id, old.request?.id);
});

test('blocked push destinations do not fall back; adjacent scenery does not block a straight swap', () => {
  const push = fixture('push');push.runtime.traversal.moveActor('peer', 17);
  const pushResult = startDungeonPlayerMovement(push.runtime, 'east', options);
  assert.equal(pushResult.blockedReason, 'movement-obstacle');
  assert.equal(pushResult.interactionFailure?.kind, 'push');
  assert.equal(pushResult.interactionFailure?.reason, 'blocked');
  assert.equal(push.engine.storage.groups!.size, 0);assert.equal(push.runtime.playerPosition.tileX, 1);
  const swap = fixture('swap');swap.runtime.traversal.moveActor('peer', 23);
  const swapResult = startDungeonPlayerMovement(swap.runtime, 'east', options);
  assert.equal(swapResult.actionKind, 'swap');
  assert.equal(swap.engine.storage.groups!.size, 1);
});

test('automatic interaction emits one synchronous player step before observers and supports relative movement', () => {
  const { runtime, engine } = fixture('push');
  const steps = new DungeonPlayerStepEvents(), system = new DungeonPlayerSystem(runtime, 7, steps), order: string[] = [];
  steps.subscribe('transition', 100, event => { assert.equal(event.to.tileX, 2);order.push('transition');return true; });
  steps.subscribe('later-rule', 200, () => { order.push('later'); });
  const off = system.subscribeGroupStep(outcome => { assert.equal(outcome.stopContinuation, true);order.push('observe'); });
  const result = system.moveRelative('forward', { ...options, faceMovementDirection: false });
  assert.equal(result.actionKind, 'push');assert.equal(system.isBusy, true);
  engine.tick(1, delta => system.update(delta));engine.tick(1, delta => system.update(delta));
  assert.deepEqual(order, ['transition', 'observe']);assert.equal(runtime.playerFacing, 'east');off();
});

test('automatic swap uses initiator walking speed and emits one player step only after both final anchors commit',()=>{
  const {runtime,engine}=fixture('swap');
  const steps=new DungeonPlayerStepEvents(),system=new DungeonPlayerSystem(runtime,7,steps);let count=0;
  steps.subscribe('check-swap',100,()=>{
    count++;assert.equal(runtime.playerPosition.tileX,2);assert.equal(runtime.traversal.body('box')!.logicalPosition.tileX,1);
  });
  const result=system.moveRelative('forward',{...options,movementSecondsPerTile:9});
  assert.equal(result.actionDurationSeconds,9);
  engine.tick(result.actionDurationSeconds!/2);assert.equal(count,0);assert.equal(runtime.playerPosition.tileX,1);
  engine.tick(result.actionDurationSeconds!/2);assert.equal(count,1);engine.tick(1);assert.equal(count,1);
});

test('player swap overtakes a moving target without replaying its interrupted move',()=>{
  const {runtime,engine}=fixture('swap');
  const old=engine.requestMove({actorId:'box',direction:'south',durationSeconds:1,basePriority:2});
  assert.equal(old.accepted,true);
  engine.tick(.2);
  const before={...runtime.traversal.body('box')!.pose};
  const result=startDungeonPlayerMovement(runtime,'east',options);
  assert.equal(result.actionKind,'swap');
  assert.equal(result.started,true);
  assert.deepEqual(runtime.traversal.body('box')!.pose,before);
  assert.equal(engine.getActiveRequest('box'),undefined);
  engine.tick(result.actionDurationSeconds!);
  assert.equal(runtime.playerPosition.tileX,2);
  assert.equal(runtime.traversal.body('box')!.tileIndex,15);
});

test('automatic swap uses world-space presented distance only in world-speed mode',()=>{
  for(const mode of ['world-units-per-second','seconds-per-tile'] as const) {
    const {runtime,engine}=fixture('swap');
    const resolve=(p:{tileX:number;tileY:number})=>[p.tileX*8,0,p.tileY*12] as const;
    engine.worldPositionFor=(x,y)=>[x*8,0,y*12];
    const bodies=[runtime.traversal.body('$dungeon-player')!,runtime.traversal.body('box')!];
    bodies.forEach(body=>engine.projectBody(body));
    const result=startDungeonPlayerMovement(runtime,'east',{resolveWorldPosition:resolve,
      movementTimingMode:mode,movementSpeed:4,movementSecondsPerTile:.2});
    assert.equal(result.actionKind,'swap');
    const limit=mode==='seconds-per-tile'?40:4;
    if(mode==='seconds-per-tile')assert.equal(result.actionDurationSeconds,.2);
    else assert.ok(result.actionDurationSeconds!>2);
    const dt=result.actionDurationSeconds!/200;let peak=0;
    for(let i=0;i<200;i++) {
      const before=bodies.map(body=>mode==='seconds-per-tile'
        ? engine.worldPositionFor!(body.pose.x,body.pose.y) : [...body.worldPosition!]);engine.tick(dt);
      bodies.forEach((body,index)=>{
        const after=mode==='seconds-per-tile'?engine.worldPositionFor!(body.pose.x,body.pose.y):body.worldPosition!;
        const speed=Math.hypot(...after.map((value,axis)=>value-before[index][axis]))/dt;
        peak=Math.max(peak,speed);assert.ok(speed<=limit+1e-4,`${mode} body ${index}, sample ${i}: ${speed} > ${limit}`);
      });
    }
    assert.ok(peak>limit*.99);
    assert.equal(runtime.playerPosition.tileX,2);
    assert.equal(runtime.traversal.body('box')!.logicalPosition.tileX,1);
  }
});

test('disabling sidestep keeps both participants on the straight path in either timing mode',()=>{
  for(const mode of ['world-units-per-second','seconds-per-tile'] as const) {
    const {runtime,engine}=fixture('swap');
    engine.worldPositionFor=(x,y)=>[x*8,0,y*12];
    const result=startDungeonPlayerMovement(runtime,'east',{
      resolveWorldPosition:p=>[p.tileX*8,0,p.tileY*12] as const,
      movementTimingMode:mode,movementSpeed:4,movementSecondsPerTile:.2,swapSidestep:false,
    });
    const duration=mode==='seconds-per-tile'?.2:2;
    assert.equal(result.actionDurationSeconds,duration);
    engine.tick(duration/2);
    for(const id of ['$dungeon-player','box']) {
      const body=runtime.traversal.body(id)!;
      assert.equal(body.presentationOffset,undefined);
      assert.deepEqual(body.worldPosition,[12,0,24]);
    }
    engine.tick(duration/2);
    assert.equal(runtime.playerPosition.tileX,2);
    assert.equal(runtime.traversal.body('box')!.logicalPosition.tileX,1);
  }
});

test('world-speed swap can explicitly ignore sidestep distance without hiding the sidestep',()=>{
  const {runtime,engine}=fixture('swap');
  const resolve=(p:{tileX:number;tileY:number})=>[p.tileX*8,0,p.tileY*12] as const;
  engine.worldPositionFor=(x,y)=>[x*8,0,y*12];
  const bodies=[runtime.traversal.body('$dungeon-player')!,runtime.traversal.body('box')!];
  bodies.forEach(body=>engine.projectBody(body));
  const result=startDungeonPlayerMovement(runtime,'east',{resolveWorldPosition:resolve,
    movementTimingMode:'world-units-per-second',movementSpeed:4,swapIgnorePresentationDistance:true});
  assert.equal(result.actionDurationSeconds,2);
  const before=bodies.map(body=>[...body.worldPosition!]);
  engine.tick(.1);
  assert.ok(bodies.some((body,index)=>Math.hypot(...body.worldPosition!.map((value,axis)=>value-before[index][axis]))/.1>4));
  assert.ok(bodies[0].presentationOffset);
  engine.tick(1.9);
  assert.equal(runtime.playerPosition.tileX,2);
});

test('automatic push obeys the walking limit in world-speed and seconds-per-tile timing modes',()=>{
  for(const mode of ['world-units-per-second','seconds-per-tile'] as const) {
    const {runtime,engine}=fixture('push');
    const resolve=(p:{tileX:number;tileY:number})=>[p.tileX*8,0,p.tileY*12] as const;
    engine.worldPositionFor=(x,y)=>[x*8,0,y*12];
    const bodies=[runtime.traversal.body('$dungeon-player')!,runtime.traversal.body('box')!];bodies.forEach(body=>engine.projectBody(body));
    const result=startDungeonPlayerMovement(runtime,'east',{resolveWorldPosition:resolve,movementTimingMode:mode,movementSpeed:4,movementSecondsPerTile:.2});
    assert.equal(result.actionKind,'push');
    const tileSeconds=mode==='seconds-per-tile'?.2:2,limit=8/tileSeconds;
    assert.ok(Math.abs(result.actionDurationSeconds!-tileSeconds*1.45)<1e-9);
    const dt=result.actionDurationSeconds!/100;
    for(let i=0;i<101;i++) {
      const before=bodies.map(body=>[...body.worldPosition!]);engine.tick(dt);
      bodies.forEach((body,index)=>assert.ok(Math.hypot(...body.worldPosition!.map((value,axis)=>value-before[index][axis]))/dt<=limit+1e-7));
    }
    assert.equal(engine.isBusy('$dungeon-player'),false);assert.equal(runtime.playerPosition.tileX,2);
  }
});

test('guide directions survive V3 and delta storage, and require a blocking collider', () => {
  const { doc } = fixture();
  const store = new DungeonMapDocumentStore(doc);
  const guideDirections = { east: 'north', 'north-east': 'north' };
  store.addComponent({ ...interaction.createDefault(), id: 'guide', entityId: 'box' });
  store.updateComponent('guide', { onPlayerPush: 'guide', guideDirections });
  const edited = store.getDocument();
  const restored = parseDungeonMapDocumentV3(encodeDungeonMapDocumentV3(edited));
  assert.deepEqual(compileSpatialDefinitions(restored).bodies.find(body => body.entityId === 'box')?.interaction?.guideDirections, guideDirections);
  const delta = createDungeonMapDocumentDelta('spatial-example', doc, edited)!;
  assert.deepEqual(applyDungeonMapDocumentDelta(doc, delta).components['spatial-interaction'], edited.components['spatial-interaction']);
  for (const bad of [{ east: 'east' }, { center: 'north' }, { east: 'invalid' }, null, []]) {
    const candidate = structuredClone(edited);
    candidate.components['spatial-interaction'][0].guideDirections = bad;
    assert.ok(compileSpatialDefinitions(candidate).issues.length);
  }
  edited.components['spatial-collider'].find(row => row.entityId === 'box')!.response = 'trigger';
  assert.ok(compileSpatialDefinitions(edited).issues.some(issue => issue.message.includes('阻挡型格子碰撞组件')));
});

const guideRuntime = (guideDirections: PlayerGuideDirections, configure?: (doc: DungeonMapDocumentV2) => void) => {
  const doc = createSpatialExampleDocument();
  const body = doc.components['spatial-body'].find(row => row.entityId === 'box')!;
  body.mobility = 'fixed';
  body.pushable = false;
  doc.components['spatial-collider'].find(row => row.entityId === 'box')!.openCorners = {northWest:false,northEast:false,southEast:false,southWest:false};
  doc.components['spatial-interaction'] = [{ ...interaction.createDefault(), id: 'box:guide',
    entityId: 'box', onPlayerPush: 'guide', guideDirections }];
  configure?.(doc);
  const spawn = { tilePosition: { x: 1, y: 2 }, worldPosition: [1, 0, 2] } as unknown as DungeonPlayerSpawnBinding;
  return createDungeonRuntime(doc, spawn, 'east');
};

test('one guide contact starts an ordinary step and retains the original attempted direction in Debug', () => {
  const runtime = guideRuntime({ east: 'north' });
  let attempt: DungeonPlayerMovementAttemptResolution | undefined;
  let contactId: number | undefined;
  const result = startDungeonPlayerMovement(runtime, 'east', {
    ...options,
    onBlockedAttempt(inspection, id) {
      assert.deepEqual(inspection.blockedObstacleIds, ['box']);
      contactId = id;
      return false;
    },
    onMovementAttemptResolved(value) { attempt = value; },
  });
  assert.equal(result.direction, 'north');
  assert.equal(runtime.playerMovement?.kind, 'move');
  assert.equal(attempt?.outcome, 'guide-started');
  assert.equal(attempt?.attemptId, contactId);
  assert.equal(attempt?.contactResponse?.requestedDirection, 'east');
  assert.deepEqual(attempt?.contactResponse?.requestedTo, { tileX: 2, tileY: 2 });
  assert.deepEqual(attempt?.contactResponse?.candidateTo, { tileX: 1, tileY: 1 });
  updateDungeonPlayerMovement(runtime, 1);
  assert.deepEqual(runtime.playerPosition, { tileX: 1, tileY: 1 });
  assert.deepEqual(runtime.traversal.body('box')?.logicalPosition, { tileX: 2, tileY: 2 });
});

test('unconfigured, unavailable and conflicting guide responses produce one original blocked attempt', () => {
  const chain = guideRuntime({ east: 'south' }, doc => {
    doc.components['spatial-attachment'].find(row => row.entityId === 'peer')!.targets = [{ kind: 'tile', tileId: doc.grid.tileIds[22] }];
    doc.components['spatial-interaction'].push({ ...interaction.createDefault(), id: 'peer:guide',
      entityId: 'peer', onPlayerPush: 'guide', guideDirections: { south: 'west' } });
  });
  const conflicting = guideRuntime({ east: 'north' }, doc => {
    doc.components['spatial-attachment'].find(row => row.entityId === 'peer')!.targets = [{ kind: 'tile', tileId: doc.grid.tileIds[16] }];
    doc.components['spatial-interaction'].push({ ...interaction.createDefault(), id: 'peer:guide',
      entityId: 'peer', onPlayerPush: 'guide', guideDirections: { east: 'south' } });
  });
  const corner = guideRuntime({ east: 'north-east' });
  corner.traversal.setActorMovementProfile('$dungeon-player', 'ground-eight-way');
  for (const [runtime, reason] of [
    [guideRuntime({ west: 'north' }), 'guide-unconfigured'],
    [guideRuntime({ east: 'north-east' }), 'direction-not-supported'],
    [corner, 'corner-blocked'],
    [chain, 'movement-obstacle'],
    [conflicting, 'guide-conflict'],
  ] as const) {
    const attempts: DungeonPlayerMovementAttemptResolution[] = [];
    const result = startDungeonPlayerMovement(runtime, 'east', { ...options, onMovementAttemptResolved: attempt => attempts.push(attempt) });
    assert.equal(result.blockedReason, 'movement-obstacle');
    assert.equal(result.direction, 'east');
    assert.ok(result.blockedObstacleIds?.includes('box'));
    assert.equal(runtime.playerMovement?.kind, 'blocked');
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].outcome, 'blocked');
    assert.equal(attempts[0].contactResponse?.reason, reason);
    assert.equal(runtime.movementResolver.activeRequests.size, 0);
  }
});

test('a higher-priority reservation rejects the proposed guide step without consuming it', () => {
  const runtime = guideRuntime({ east: 'north' });
  runtime.traversal.registerActor({ id: 'reserved-by', kind: 'agent', tileIndex: 7,
    enabled: true, blocksMovement: true, movementProfileId: 'ground' });
  assert.equal(runtime.movementResolver.requestMove({
    actorId: 'reserved-by', direction: 'east', durationSeconds: 1, basePriority: 10000,
  }).accepted, true);
  let attempt: DungeonPlayerMovementAttemptResolution | undefined;
  const result = startDungeonPlayerMovement(runtime, 'east', {
    ...options, onMovementAttemptResolved(value) { attempt = value; },
  });
  assert.equal(result.blockedReason, 'movement-obstacle');
  assert.deepEqual(result.blockedObstacleIds, ['box']);
  assert.equal(attempt?.contactResponse?.reason, 'reservation-conflict');
  assert.deepEqual(attempt?.contactResponse?.blockingEntityIds, ['reserved-by']);
  assert.ok(runtime.movementResolver.getActiveRequest('reserved-by'));
  assert.equal(runtime.movementResolver.getActiveRequest('$dungeon-player'), undefined);
});

test('scripted steps and contact interceptors retain priority over guide responses', () => {
  const scripted = guideRuntime({ east: 'north' });
  const result = startDungeonPlayerMovement(scripted, 'east', { ...options, scriptedStep: true });
  assert.equal(result.blockedReason, 'movement-obstacle');
  assert.equal(scripted.playerMovement, null);
  const claimed = guideRuntime({ east: 'north' });
  const attempts: DungeonPlayerMovementAttemptResolution[] = [];
  assert.equal(startDungeonPlayerMovement(claimed, 'east', {
    ...options, onBlockedAttempt: () => true, onMovementAttemptResolved: attempt => attempts.push(attempt),
  }).handled, true);
  assert.deepEqual(attempts.map(attempt => attempt.outcome), ['claimed']);
  assert.equal(claimed.playerMovement, null);
});

test('art tuning stair preset redirects east and northeast around the same fixed obstruction', () => {
  const preset = new URL('../../config/dungeonMapPresets/dungeon_art_tuning.json', import.meta.url);
  const document = parseDungeonMapDocumentV3(JSON.parse(readFileSync(preset, 'utf8')));
  const spawn = { tilePosition: { x: 12, y: 12 }, worldPosition: [12, 0, 12] } as unknown as DungeonPlayerSpawnBinding;
  for (const input of ['east', 'north-east'] as const) {
    const runtime = createDungeonRuntime(document, spawn, 'east');
    runtime.traversal.setActorMovementProfile('$dungeon-player', 'ground-eight-way');
    const result = startDungeonPlayerMovement(runtime, input, options);
    assert.equal(result.direction, 'north');
    assert.deepEqual(result.to, { tileX: 12, tileY: 11 });
    updateDungeonPlayerMovement(runtime, 1);
    const continued = startDungeonPlayerMovement(runtime, 'east', options);
    assert.equal(continued.blockedReason, undefined);
    assert.deepEqual(continued.to, { tileX: 13, tileY: 11 });
  }
});

function stackedPush() {
  const { runtime, engine } = fixture('push');
  const world = runtime.traversal;
  const player = world.body('$dungeon-player')!;
  const box = world.body('box')!, peer = world.body('peer')!;
  peer.onPlayerPush = 'push';
  peer.pushable = true;
  box.stackPriority = 10;
  peer.stackPriority = 0;
  for (const body of [box, peer]) {
    const collider = world.spatial.colliders.get(body.colliderIds[0]!)!;
    collider.collisionLayer = body === box ? 32 : 64;
    collider.collisionMask = 2;
  }
  world.moveActor(peer.id, box.tileIndex);
  const steps = new DungeonPlayerStepEvents();
  const system = new DungeonPlayerSystem(runtime, 1, steps);
  const entered: number[] = [];
  steps.subscribe('test', 0, event => { entered.push(event.to.tileX); });
  return { runtime, engine, world, player, box, peer, system, entered };
}

test('推动规则按参与者优先级决策，同分时上层先于底层和发起者，调试覆盖优先', () => {
  for (const [rank, response, forced, all] of [
    [11, 'top-only', undefined, true],
    [10, 'top-only', undefined, false],
    [0, 'inherit', undefined, true],
    [11, 'top-only', 'top-only', false],
    [0, 'top-only', 'all', true],
  ] as const) {
    const { system, engine, player, box, peer } = stackedPush();
    player.pushStrategy = 'all';
    player.pushPriority = rank;
    box.receivedPushStrategy = response;
    box.pushPriority = 10;
    peer.receivedPushStrategy = 'all';
    peer.pushPriority = 10;
    const result = system.move('east', { ...options, pushStrategy: forced });
    assert.equal(result.actionKind, 'push');
    box.receivedPushStrategy = all ? 'top-only' : 'all';
    box.pushPriority = 100;
    engine.tick(2);
    assert.deepEqual([player.tileIndex, box.tileIndex, peer.tileIndex], all ? [16, 17, 17] : [15, 17, 16]);
  }
});

test('只推上层时未参与的底层不决定运动模式，持续推动无法跟进则退回分段', () => {
  const { system, engine, player, box, peer } = stackedPush();
  peer.pushPriority = 99;
  peer.pushMotion = { receivedPushMode: 'inertia' };
  box.pushMotion = { receivedPushMode: 'continuous' };
  const result = system.move('east', options);
  const group = engine.storage.groups!.get(result.actionId!)!;
  assert.equal(group.motion?.mode, 'step');
  engine.tick(3);
  assert.deepEqual([player.tileIndex, box.tileIndex, peer.tileIndex], [15, 17, 16]);
});

test('推动策略与运动独立仲裁，慢接触中取消不提前提交、不留下持续接触', () => {
  const { system, engine, player, box, peer } = stackedPush();
  peer.pushPriority = 90;
  peer.receivedPushStrategy = 'all';
  box.pushPriority = 40;
  box.pushMotion = { receivedPushMode: 'continuous', pushContactSpeed: .1, pushSpeed: 2 };
  const result = system.move('east', options);
  const group = engine.storage.groups!.get(result.actionId!)!;
  assert.equal(group.motion?.mode, 'continuous');
  assert.equal(group.motion?.speed, 2);
  assert.equal(group.members.length, 3);
  engine.tick(group.duration * .6);
  assert.equal(group.contacted, undefined);
  assert.equal(group.committed, false);
  engine.cancelGroup(group.id);
  engine.tick(10);
  assert.deepEqual([player.tileIndex, box.tileIndex, peer.tileIndex], [15, 16, 16]);
  assert.equal(player.presentationOffset, undefined);
  assert.equal(engine.hasActiveRequests, false);
});

test('默认 A 根据实时堆叠优先级只推上层，原地推动不触发玩家走格', () => {
  for (const priority of [0, 20]) {
    const { system, engine, player, box, peer, entered } = stackedPush();
    peer.stackPriority = priority;
    const [top, lower] = priority ? [peer, box] : [box, peer];
    const result = system.move('east', options);
    assert.equal(result.actionKind, 'push');
    assert.deepEqual(result.to, result.from);
    assert.equal(system.isBusy, true);
    engine.tick(0.6);
    assert.equal(player.pose.x, 1);
    assert.equal(lower.pose.x, 2);
    engine.tick(2);
    assert.deepEqual([player.tileIndex, top.tileIndex, lower.tileIndex], [15, 17, 16]);
    assert.deepEqual(entered, []);
    assert.equal(system.isBusy, false);
  }
});

test('B 由发起者配置，整组一次提交，玩家只触发一次走格', () => {
  const { system, engine, player, box, peer, entered, world } = stackedPush();
  player.pushStrategy = 'all';
  const result = system.moveRelative('forward', options);
  assert.equal(result.actionKind, 'push');
  assert.deepEqual(engine.storage.groups!.get(result.actionId!)!.members.map(m => m.actorId), [player.id, box.id, peer.id]);
  engine.tick(0.9);
  assert.deepEqual([player.tileIndex, box.tileIndex, peer.tileIndex], [16, 17, 17]);
  engine.tick(2);
  assert.deepEqual(world.getStackAt(17), ['peer', 'box']);
  assert.deepEqual(entered, [2]);
});

test('B 仅下层目标被阻挡时也不能部分推动', () => {
  const { system, engine, player, box, peer, world } = stackedPush();
  world.registerActor({ id: 'wall', kind: 'dynamic', tileIndex: 17, enabled: true,
    blocksMovement: true, movementProfileId: 'ground', collisionLayer: 1, collisionMask: 64 });
  assert.equal(world.shouldActorsBlock(box.id, 'wall'), false);
  assert.equal(world.shouldActorsBlock(peer.id, 'wall'), true);
  const result = system.move('east', { ...options, pushStrategy: 'all' });
  assert.equal(result.interactionFailure?.kind, 'push');
  assert.equal(engine.storage.groups!.size, 0);
  assert.deepEqual([player.tileIndex, box.tileIndex, peer.tileIndex], [15, 16, 16]);
});

test('B 在提交前取消后全员回到原点', () => {
  const { system, engine, player, box, peer, entered } = stackedPush();
  const result = system.move('east', { ...options, pushStrategy: 'all' });
  engine.tick(0.65);
  engine.cancelGroup(result.actionId!);
  engine.tick(2);
  assert.deepEqual([player.pose.x, box.pose.x, peer.pose.x], [1, 2, 2]);
  assert.deepEqual(entered, []);
});
