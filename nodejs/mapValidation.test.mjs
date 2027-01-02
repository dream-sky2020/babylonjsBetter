import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { mapServices } from '../labs/kit/mapSaveValidation.ts';
import { componentRegistry } from '../core/entity/componentCatalog.ts';
import {
  parseDungeonMapDocumentV3,
  encodeDungeonMapDocumentV3,
} from '../core/map-document/dungeonMapDocument.storageV3.ts';
import { validateMapComponents } from '../core/map-document/dungeonMapComponentValidation.ts';
import { DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS } from '../core/dungeon-movement/dungeonMovement.direction.ts';
import { validateDungeonMapPresetPayload } from './validation/presets.mjs';

const folder = new URL('../config/dungeonMapPresets/', import.meta.url);
const fixtures = readdirSync(folder)
  .filter((name) => name.endsWith('.json') && name !== 'index.json')
  .map((name) => JSON.parse(readFileSync(new URL(name, folder), 'utf8')));
const sample = () =>
  structuredClone(fixtures.find((doc) => doc.identity.presetKey === 'dungeon_interaction_test'));
const validate = (doc) => validateDungeonMapPresetPayload({ [doc.identity.presetKey]: doc });
const event = (doc) => doc.components.event.find((e) => e.trigger === 'interact');

test('every component module is registered with its original definition', async () => {
  const root = new URL('../core/entity/components/', import.meta.url);
  for (const file of readdirSync(root).filter((f) => f.endsWith('.component.ts'))) {
    const { componentDefinition: def } = await import(new URL(file, root));
    assert.equal(componentRegistry.get(def.type), def, file);
  }
});

test('the save validator covers every declared map service without loading handlers', async () => {
  const root = new URL('../labs/modules/', import.meta.url);
  const seen = new Set();
  for (const file of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.service-actions.ts'))) {
    const { default: specs } = await import(new URL(file.replaceAll('\\', '/'), root));
    for (const [id, spec] of Object.entries(specs)) {
      assert.ok(!seen.has(id), id);
      seen.add(id);
      assert.equal(mapServices.get(id), spec, id);
    }
  }
});
test('all shipped maps survive editor encoding, API save validation and runtime validation', () => {
  for (const source of fixtures) {
    const doc = parseDungeonMapDocumentV3(source);
    for (const phase of ['edit', 'save', 'runtime'])
      assert.deepEqual(validateMapComponents(doc, phase), [], source.identity.presetKey + ' ' + phase);
    assert.deepEqual(validate(encodeDungeonMapDocumentV3(doc)), []);
  }
});

test('events and variable triggers support all eight directions, direct and service actions', () => {
  for (const direction of DUNGEON_EIGHT_WAY_MOVEMENT_DIRECTIONS) {
    for (const action of [
      { type: 'actor-move-step', targetEntityId: '$dungeon-player', direction },
      { type: 'service', commandId: 'actor.move-step', parameters: { entityId: '$dungeon-player', direction } },
    ]) {
      const d = sample();
      event(d).action = action;
      d.components['variable-trigger'][0].action = structuredClone(action);
      assert.deepEqual(validate(d), []);
    }
  }
});
test('component definitions reject malformed movement, collision, transition and display parameters', () => {
  for (const [kind, patch] of [
    ['spatial-body', { pushStrategy: 'bad' }],
    ['spatial-body', { pushPriority: 1.25 }],
    ['spatial-body', { pushSpeed: -1 }],
    ['actor-spawn', { pushSlideTiles: 33 }],
    ['spatial-interaction', { onPlayerPush: 'bad' }],
    [
      'spatial-collider',
      {
        cells: [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
      },
    ],
    ['spatial-collider', { collisionMask: -1 }],
    ['spatial-collider', { openCorners: { northWest: true } }],
    ['agent-timing', { stackPriority: 0.1 }],
    ['agent-timing', { actionPeriod: -1 }],
    ['agent-controller', { controllerId: '' }],
    ['dungeon-exit', { triggers: [] }],
    ['dungeon-entrance', { entranceId: '' }],
    ['scene-environment', { tileSpacing: [0, 1] }],
    ['dungeon-overhead-view', { pitchDeg: 0 }],
    ['faction', { factionId: '' }],
    ['agent-timing', { version: 99 }],
  ]) {
    const d = structuredClone(fixtures.find((doc) => doc.components[kind]?.length));
    Object.assign(d.components[kind][0], patch);
    assert.ok(validate(d).length, kind + JSON.stringify(patch));
  }
});
test('invalid local references and malformed actions fail before persistence', () => {
  for (const action of [
    { type: 'actor-move-step', targetEntityId: 'missing', direction: 'north' },
    { type: 'actor-move-step', targetEntityId: '$dungeon-player', direction: 'unknown' },
    {
      type: 'service',
      commandId: 'actor.move-step',
      parameters: { entityId: '$dungeon-player', direction: 'invalid' },
    },
    {
      type: 'service',
      commandId: 'actor.teleport',
      parameters: { entityId: '$dungeon-player', tileId: 'tile:5000,0' },
    },
    {
      type: 'shared-variable',
      variableOperation: 'add',
      variableId: 'plate-trigger-count',
      value: 1,
      minimum: 1.5,
    },
    { type: 'dialogue', presetKey: 'test', entryNodeId: 'entry', inputs: { bad: [] } },
    { type: 'service', commandId: 'player.set-push-policy', parameters: { pushSpeed: -1 } },
    {
      type: 'service',
      commandId: 'agent.configure-group',
      parameters: { agents: [{ entityId: 'missing', pushPriority: 1 }] },
    },
    {
      type: 'service',
      commandId: 'agent.set-stack-priority',
      parameters: { entityId: 'push-multi-crate', priority: 1.2 },
    },
    { type: 'message', text: 'message', light: 'invalid' },
  ]) {
    for (const select of [event, (d) => d.components['variable-trigger'][0]]) {
      const d = sample();
      select(d).action = action;
      assert.ok(validate(d).length, JSON.stringify(action));
    }
  }
  const d = sample();
  Object.assign(event(d), { trigger: 'enter', targetRule: 'front' });
  assert.ok(validate(d).length);
});
test('dialogue drafts remain editable and saveable, but cannot execute', () => {
  const d = sample();
  event(d).action = { type: 'dialogue', presetKey: '', entryNodeId: '' };
  const doc = parseDungeonMapDocumentV3(d);
  assert.deepEqual(validateMapComponents(doc, 'edit'), []);
  assert.deepEqual(validate(d), []);
  assert.ok(validateMapComponents(doc, 'runtime').length);
});
test('malformed tables return errors and legacy actions are preserved without mutation', () => {
  const d = sample();
  Object.assign(event(d), { version: 1, actionId: 'custom', trigger: 'custom' });
  const snapshot = structuredClone(d);
  assert.deepEqual(validate(d), []);
  assert.deepEqual(d, snapshot);
  for (const bad of [null, {}, [null]]) {
    d.components['spatial-body'] = bad;
    assert.ok(validate(d).length);
  }
});
