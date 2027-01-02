import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseDungeonMapDocumentV3, encodeDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { validateDungeonMapDocumentV2 } from '../map-document/dungeonMapDocument.validation.ts';
import { DungeonMapDocumentQuery } from '../map-document/dungeonMapDocument.query.ts';
import { resolveDungeonDocumentPlayerSpawn } from '../dungeon-player-spawn/dungeonPlayerSpawn.document.ts';
import { createDungeonRuntime } from '../dungeon-runtime/dungeonRuntime.ts';
import { createDungeonInteractionControl } from './dungeonInteractionControl.ts';
import { DungeonInteractionRouter, type InteractionQuery } from './DungeonInteractionRouter.ts';
import { componentDefinition, upgradeInteractionEvent, validateInteractionEvent, type IEventComponent } from '../entity/components/event.component.ts';
import { DungeonMapDocumentStore } from '../map-document/dungeonMapDocument.store.ts';
import { validateDungeonInteractionDocument } from './dungeonInteraction.validation.ts';

const stored = () => JSON.parse(fs.readFileSync(new URL('../../config/dungeonMapPresets/dungeon_interaction_test.json', import.meta.url), 'utf8'));
const input = (trigger: InteractionQuery['trigger'] = 'interact'): InteractionQuery => ({ loadId: 1, trigger, position: { tileX: 1, tileY: 2 }, facing: 'south' });
const tick = () => new Promise(resolve => setImmediate(resolve));
const scenes = {
  'interaction-main-ground': JSON.parse(fs.readFileSync(new URL('../../config/sceneEnvironmentPresets/interaction-main-ground.json', import.meta.url), 'utf8')),
};
function runtime(source = stored()) {
  const doc = parseDungeonMapDocumentV3(source);
  const value = createDungeonRuntime(doc, resolveDungeonDocumentPlayerSpawn(doc, scenes));
  value.traversal.registerActor({ id: 'guide', kind: 'agent', tileIndex: 3 * value.map.width + 1, enabled: true, blocksMovement: true, movementProfileId: 'ground-four-way' });
  // A map-backed actor keeps its authored position on registration. Place it in front of the test player.
  value.traversal.moveActor('guide', 3 * value.map.width + 1);
  return value;
}
test('V3 interactions roundtrip, authoring permits incomplete drafts, execution rejects them, and V1 data is preserved', () => {
  const source = stored(), doc = parseDungeonMapDocumentV3(source);
  assert.deepEqual(validateDungeonInteractionDocument(doc), []);
  assert.deepEqual(encodeDungeonMapDocumentV3(doc).components.event, source.components.event);
  const draft = structuredClone(doc); Object.assign(draft.components.event[0], { action: { type: 'dialogue', presetKey: '', entryNodeId: '' } });
  assert.deepEqual(validateDungeonMapDocumentV2(draft), []);
  assert.ok(validateDungeonInteractionDocument(draft).length >= 2);
  const legacy: IEventComponent = { id: 'old', type: 'event', version: 1, trigger: 'custom-trigger', actionId: 'old-business', payload: { value: 7 }, once: true, extra: 'retain' };
  const upgraded = upgradeInteractionEvent(legacy);
  assert.equal(upgraded.extra, 'retain'); assert.equal(upgraded.once, true);
  assert.deepEqual(upgraded.action, { type: 'legacy', actionId: 'old-business', payload: { value: 7 } });
  assert.deepEqual(validateInteractionEvent(upgraded), []);
  assert.equal(legacy.version, 1);
  assert.ok(validateInteractionEvent({ ...upgraded, action: { type: 'dialogue', presetKey: 'test', entryNodeId: 'start' }, trigger: 'enter', targetRule: 'front' }).length);
});
test('NPC queries follow live position, reject moving/disabled actors and reject stale sessions', () => {
  const current = runtime(); let moving = false;
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => moving }));
  assert.deepEqual(control.find(input()).map(item => item.entityId).sort(), ['guide', 'notice']);
  moving = true; assert.deepEqual(control.find(input()).map(item => item.entityId), ['notice']); moving = false;
  current.traversal.moveActor('guide', 3 * current.map.width + 3);
  assert.deepEqual(control.find(input()).map(item => item.entityId), ['notice']);
  const newPosition = { ...input(), position: { tileX: 3, tileY: 2 } };
  assert.deepEqual(control.find(newPosition).map(item => item.entityId), ['guide']);
  current.traversal.body('guide')!.enabled = false; assert.equal(control.find(newPosition).length, 0);
  assert.equal(control.find({ ...input(), loadId: 2 }).length, 0);
  assert.equal(control.find({ ...input('enter'), position: { tileX: 2, tileY: 2 } })[0].entityId, 'step-point');
});

test('the stationary Agent opens portrait dialogue only as a front interaction', () => {
  const current = runtime();
  current.traversal.registerActor({ id: 'test-push-agent', kind: 'agent', tileIndex: 3 * current.map.width + 4,
    enabled: true, blocksMovement: true, movementProfileId: 'ground-four-way' });
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => false }));
  const approach = { ...input(), position: { tileX: 3, tileY: 3 }, facing: 'east' as const };
  const target = control.find(approach).find(item => item.entityId === 'test-push-agent');
  assert.equal(target?.id, 'test-push-agent:portrait-dialogue');
  assert.deepEqual(target?.action, { type: 'dialogue', presetKey: 'dialogue_portrait_test', entryNodeId: 'start', uiPresetKey: 'dialogue_test_ui' });
  assert.equal(control.find({ ...approach, facing: 'west' }).some(item => item.entityId === 'test-push-agent'), false);
  const fromEast = { ...input(), position: { tileX: 5, tileY: 3 }, facing: 'west' as const };
  assert.equal(control.find(fromEast).find(item => item.entityId === 'test-push-agent')?.id, 'test-push-agent:portrait-dialogue');
});

test('the plate patrol Agent opens the twelve-layout dialogue at its north waypoint', () => {
  const current = runtime();
  current.traversal.registerActor({ id: 'room-agent-patrol', kind: 'agent', tileIndex: 6,
    enabled: true, blocksMovement: true, movementProfileId: 'ground-four-way' });
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => false }));
  const matches = control.find({ ...input(), position: { tileX: 5, tileY: 0 }, facing: 'east' });
  const target = matches.find(item => item.entityId === 'room-agent-patrol');
  assert.equal(matches[0], target);
  assert.equal(target?.id, 'room-agent-patrol:presentation-dialogue');
  assert.deepEqual(target?.action, { type: 'dialogue', presetKey: 'dialogue_presentation_test', entryNodeId: 'start', uiPresetKey: 'default_dialogue_ui' });
});

test('the path guard offers the visuals dialogue when faced at either waypoint', () => {
  const current = runtime();
  const id = 'room-agent-obstacle-check';
  current.traversal.registerActor({ id, kind: 'agent', tileIndex: 5 * current.map.width + 7,
    enabled: true, blocksMovement: true, movementProfileId: 'ground-four-way' });
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => false }));
  for (const tileY of [5, 6]) {
    if (tileY === 6) current.traversal.moveActor(id, tileY * current.map.width + 7);
    const approach = { ...input(), position: { tileX: 6, tileY }, facing: 'east' as const };
    const target = control.find(approach)[0];
    assert.equal(target?.entityId, id);
    assert.deepEqual(target.action, { type: 'dialogue', presetKey: 'dialogue_visuals_test', entryNodeId: 'start', uiPresetKey: 'default_dialogue_ui' });
    assert.equal(control.find({ ...approach, facing: 'west' }).some(item => item.entityId === id), false);
  }
});

test('authoring a new interaction point permits incremental fields and undo before execution', () => {
  const store = new DungeonMapDocumentStore(parseDungeonMapDocumentV3(stored()));
  store.addEntity({ id: 'draft-point', entityType: 'interaction-point' });
  store.attachEntity('draft-point', { kind: 'tile', tileId: 'tile:0,0' });
  const event = { ...componentDefinition.createDefault(), entityId: 'draft-point' };
  store.addComponent(event);
  assert.ok(validateDungeonInteractionDocument(store.getDocument()).length);
  store.updateComponent(event.id, { action: { type: 'dialogue', presetKey: 'dialogue_test' } });
  assert.ok(validateDungeonInteractionDocument(store.getDocument()).length);
  store.updateComponent(event.id, { action: { type: 'dialogue', presetKey: 'dialogue_test', entryNodeId: 'greeting' } });
  assert.deepEqual(validateDungeonInteractionDocument(store.getDocument()), []);
  assert.equal(store.undo(), true);
  assert.ok(validateDungeonInteractionDocument(store.getDocument()).length);
});

test('debug descriptions follow logical tiles even when the body is rendered elsewhere', () => {
  const current = runtime();
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => true }));
  assert.equal(control.describe(2).length, 0);
  const snapshot = control.describe(1);
  assert.equal(snapshot.find(row => row.entityId === 'test-push-agent')?.kind, 'dialogue');
  assert.equal(snapshot.find(row => row.entityId === 'remove-barrier')?.kind, 'service');
  assert.equal(snapshot.find(row => row.entityId === 'once-notice')!.once, true);
  assert.equal(snapshot.find(row => row.entityId === 'exit')!.kind, 'transition');
  assert.equal(snapshot.find(row => row.entityId === 'guide')!.moving, true);
  const guide = current.traversal.body('guide')!;
  guide.worldPosition = [20, .25, 24];
  const beforeCommit = control.describe(1).find(row => row.entityId === 'guide')!;
  assert.deepEqual(beforeCommit.placement, { kind: 'tile', tileX: 1, tileY: 3 });
  assert.equal(beforeCommit.tracksBody, true);
  current.traversal.moveActor('guide', 3 * current.map.width + 3);
  guide.enabled = false;
  const updated = control.describe(1).find(row => row.entityId === 'guide')!;
  assert.deepEqual(updated.placement, { kind: 'tile', tileX: 3, tileY: 3 });
  assert.equal(updated.enabled, false);
  updated.placement.tileX = 999;
  assert.equal(guide.logicalPosition.tileX, 3);
  assert.equal(current.map.document.components.event[0].enabled, undefined);
});
test('a different wall occludes an NPC while the NPC own collision does not', () => {
  const source = stored(), doc = parseDungeonMapDocumentV3(source);
  const side = new DungeonMapDocumentQuery(doc).getSide('tile:1,2', 'south')!;
  source.entities.push({ id: 'wall', entityType: 'spatial-object', enabled: true });
  source.components['spatial-attachment'].push({ id: 'wall:attachment', entityId: 'wall', type: 'spatial-attachment', version: 1, targets: [{ kind: 'side', sideId: side.id }] });
  source.components['spatial-body'].push({ id: 'wall:body', entityId: 'wall', type: 'spatial-body', version: 1, activeByDefault: true, mobility: 'fixed', pushable: false, initialFacing: 'north', movementProfileId: 'ground' });
  source.components['spatial-collider'].push({ id: 'wall:collider', entityId: 'wall', type: 'spatial-collider',version:2,response:'block',openCorners:{northWest:false,northEast:false,southEast:false,southWest:false} });
  const current = runtime(source);
  const control = createDungeonInteractionControl(() => ({ loadId: 1, map: current.map, world: current.traversal, moving: () => false }));
  assert.deepEqual(control.find(input()).map(item => item.entityId), ['notice']);
});
test('one trigger selects one action, ties fail closed, and blocking/async reset cannot execute a second action', async () => {
  const router = new DungeonInteractionRouter(); let talk = 0, teleport = 0, release!: () => void;
  const off = router.register({ id: 'dialogue', find: () => [{ id: 'talk', entityId: 'npc', label: 'NPC', priority: 10, rank: 0,
    execute: () => { talk++; return new Promise<void>(resolve => { release = resolve; }); } }] });
  router.register({ id: 'transition', find: () => [{ id: 'exit', entityId: 'exit', label: '出口', priority: 0, rank: 0, execute: () => { teleport++; } }] });
  assert.equal(router.dispatch(input()), true); router.dispatch(input()); assert.equal(talk, 1); assert.equal(teleport, 0);
  const previous = release;
  router.reset(); router.dispatch(input()); const latest = release;
  previous(); await tick(); assert.equal(router.inspect().busy, true);
  latest(); await tick(); assert.equal(router.inspect().busy, false);
  off(); router.dispatch(input()); await tick(); assert.equal(teleport, 1);
  router.register({ id: 'conflict', find: () => [{ id: 'other', entityId: 'other', label: '调查点', priority: 0, rank: 0, execute: () => { talk++; } }] });
  router.dispatch(input()); assert.match(router.inspect().error, /冲突/); assert.equal(teleport, 1);
  assert.equal(router.dispatch({ ...input('enter'), from: { ...input().position } }), false);
  router.dispose(); assert.equal(router.dispatch(input()), false);
});

test('synchronous map messages handle E without consuming movement triggers', () => {
  const router = new DungeonInteractionRouter();
  let shown = 0;
  router.register({ id: 'message', find: () => [{
    id: 'notice', entityId: 'notice', label: '地图提示', priority: 0, rank: 0,
    stopMovement: false,
    execute() { shown++; },
  }] });
  const enter = { ...input('enter'), from: { tileX: 0, tileY: 0 } };
  assert.equal(router.dispatch(enter), false);
  assert.equal(router.dispatch(input('move-attempt')), false);
  assert.equal(router.dispatch(input()), true);
  assert.equal(shown, 3);
  assert.equal(router.inspect().busy, false);
});

test('Agent messages execute independently of player dialogue and player-only providers', async () => {
  const router = new DungeonInteractionRouter();
  let finish!: () => void;
  let shown = 0;
  router.register({ id: 'player-dialogue', find() { return [{
    id: 'dialogue', entityId: 'npc', label: 'NPC', priority: 10, rank: 0,
    execute: () => new Promise<void>(resolve => { finish = resolve; }),
  }]; } });
  router.register({ id: 'map-messages', acceptsAgents: true, find() { return [{
    id: 'notice', entityId: 'notice', label: '地图提示', priority: 0, rank: 0,
    execute() { shown++; },
  }]; } });
  assert.equal(router.dispatch(input()), true);
  assert.equal(router.inspect().busy, true);
  assert.equal(router.dispatch({ ...input(), actorId: 'guard' }), true);
  assert.equal(shown, 1);
  assert.equal(router.inspect().busy, true);
  finish();
  await tick();
  assert.equal(router.inspect().busy, false);
});

test('B2 面前格命中 NPC 副格，空锚点不匹配，多个组件只产生一次交互',()=>{
  const source = stored();
  const rows = source.components['spatial-collider'];
  const guide = rows.find((c:{entityId:string})=>c.entityId==='guide');
  guide.cells=[{x:1,y:0},{x:2,y:0}];
  rows.push({...guide,id:'guide:area',response:'trigger'});
  const current=runtime(source);
  const control=createDungeonInteractionControl(()=>({loadId:1,map:current.map,world:current.traversal,moving:()=>false}));
  assert.ok(!control.find(input()).some(item=>item.entityId==='guide'));
  const query={...input(),position:{tileX:2,tileY:2}};
  const hits=control.find(query).filter(item=>item.entityId==='guide');
  assert.equal(hits.length,1);
  assert.equal(hits[0].contact?.localX,1);
  assert.equal(hits[0].contact?.colliderId,guide.id);
  current.traversal.moveActor('guide',3*current.map.width+4);
  assert.ok(!control.find(query).some(item=>item.entityId==='guide'));
});
