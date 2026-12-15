import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseDungeonMapDocumentV3 } from '../../../../core/map-document/dungeonMapDocument.storageV3.ts';
import { LabMemoryRegistry } from '../../../kit/shared-memory/LabMemory.ts';
import { createDungeonEntityDataView, DUNGEON_ENTITY_DATA_MEMORY } from './dungeonEntityData.memory.ts';
import { DUNGEON_SESSION_INFO_MEMORY, createDungeonSessionInfoController } from './dungeonSession.memory.ts';

test('the registered entity data view follows live edits and the committed map', () => {
  const source = new URL('../../../../config/dungeonMapPresets/dungeon_interaction_room.json', import.meta.url);
  const document = parseDungeonMapDocumentV3(JSON.parse(readFileSync(source, 'utf8')));
  const registry = new LabMemoryRegistry();
  const handle = registry.scope('dungeon-map-loader').acquire(DUNGEON_ENTITY_DATA_MEMORY);
  const view = createDungeonEntityDataView(document);
  handle.replace(view);
  const box = document.components['entity-data'].find(row => row.entityId === 'room-supply-box-west');
  assert.ok(box);
  const inspect = () => registry.inspectValue(handle.key) as ReturnType<typeof view.read>;
  assert.match(inspect().entities['room-supply-box-west'].toml, /= 0/);
  box.toml = 'stock = 1';
  assert.equal(inspect().entities['room-supply-box-west'].toml, 'stock = 1');
  const snapshot = inspect();
  snapshot.entities['room-supply-box-west'].toml = 'stock = 100';
  assert.equal(box.toml, 'stock = 1');
  const next = structuredClone(document);
  next.identity.presetKey = 'next';
  delete next.components['entity-data'];
  handle.replace(createDungeonEntityDataView(next));
  assert.deepEqual(inspect(), { presetKey: 'next', entities: {} });
  handle.replace(null);
  assert.deepEqual(registry.inspectValue(handle.key), { presetKey: null, entities: {} });
  registry.dispose();
});

test('session metadata stays shallow and publishes active identity only after commit', () => {
  const registry = new LabMemoryRegistry();
  const memory = registry.scope('loader').acquire(DUNGEON_SESSION_INFO_MEMORY);
  const controller = createDungeonSessionInfoController(memory);
  assert.equal(memory.key, 'dungeon.session'); assert.equal(memory.current.status, 'idle');
  controller.begin(1, 'a');
  assert.equal(memory.current.loadId, null); assert.equal(memory.current.pendingPresetKey, 'a');
  controller.commit(1, 'a', 'map-a');
  controller.begin(2, 'b');
  assert.equal(memory.current.mapId, 'map-a'); assert.equal(memory.current.status, 'loading');
  controller.fail(2, new Error('load failed'));
  assert.equal(memory.current.mapId, 'map-a'); assert.equal(memory.current.status, 'failed');
  assert.equal(memory.current.pendingLoadId, null); assert.equal(memory.current.error, 'load failed');
  assert.ok(Object.values(registry.inspectValue(memory.key) as object).every(value => value === null || typeof value !== 'object'));
});

test('superseded loads and post-disposal completions cannot overwrite metadata', () => {
  const registry = new LabMemoryRegistry(), memory = registry.scope('loader').acquire(DUNGEON_SESSION_INFO_MEMORY);
  const controller = createDungeonSessionInfoController(memory);
  controller.begin(1, 'a'); controller.begin(2, 'b');
  assert.equal(controller.fail(1, 'old error'), false);
  assert.equal(controller.commit(1, 'a', 'map-a'), false);
  assert.equal(memory.current.pendingLoadId, 2);
  assert.equal(controller.commit(2, 'b', 'map-b'), true);
  controller.begin(3, 'c'); controller.clear();
  assert.equal(controller.commit(3, 'c', 'map-c'), false);
  assert.equal(controller.fail(3, 'late error'), false);
  assert.equal(memory.current.status, 'idle'); assert.equal(memory.current.mapId, null);
});
