import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bindDialogueInputs, readDialogueBinding, refreshDialogueTomlInput } from '../dialogue-map/dialogueInputs.ts';
import { parseDialogueEditorDocument } from '../dialogue-map/dialogueMap.ts';
import type { DialogueInteractionAction } from '../entity/components/event.component.ts';
import { parseDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { addDungeonDialogueTomlValue, readDungeonDialogueComponentInput } from './dungeonDialogueComponentInput.ts';
import { compileDialogueEditorDocument } from '../dialogue-map/dialogueCompiler.ts';
import { compileSpatialDefinitions } from '../dungeon-spatial/dungeonSpatialDefinition.ts';

const readPreset = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../config/${path}`, import.meta.url), 'utf8'));

test('all three cardboard boxes compile to fixed full-tile blockers', () => {
  const map = parseDungeonMapDocumentV3(readPreset('dungeonMapPresets/dungeon_interaction_room.json'));
  const { bodies, issues } = compileSpatialDefinitions(map);
  assert.deepEqual(issues, []);
  for (const [entityId, tileId] of [
    ['room-supply-box-east-interact', 'tile:1,0'],
    ['room-cardboard-box-interact', 'tile:2,1'],
    ['room-supply-box-west-interact', 'tile:3,0'],
  ]) {
    const body = bodies.find(item => item.entityId === entityId);
    assert.ok(body);
    assert.deepEqual(body.anchor, { kind: 'tile', tileId });
    assert.equal(body.initial.mobility, 'fixed');
    assert.equal(body.initial.pushable, false);
    assert.equal(body.initial.activeByDefault, true);
    assert.ok(body.colliders.some(collider => collider.response === 'block' && Object.values(collider.openCorners).every(open => !open)));
  }
});

test('the room supply interaction reads both component sources and reports missing fields', () => {
  const map = parseDungeonMapDocumentV3(readPreset('dungeonMapPresets/dungeon_interaction_room.json'));
  for (const [side, member, quantity] of [['east', '值班员', 3], ['west', '保管员', 0]] as const) {
    const event = map.components.event.find(row => row.id === `room-supply-box-${side}-interact:interact`);
    assert.ok(event);
    const action = event.action as DialogueInteractionAction;
    const dialogue = parseDialogueEditorDocument(readPreset(`dialogueMapPresets/${action.presetKey}.json`));
    const result = compileDialogueEditorDocument(dialogue, action.entryNodeId);
    assert.ok(result.program);
    const supplied = Object.fromEntries(Object.entries(action.inputs ?? {}).map(([name, binding]) => {
      assert.ok(typeof binding === 'object' && binding.kind === 'entity-component-field');
      return [name, readDungeonDialogueComponentInput(map, event.entityId, name, binding)];
    }));
    const inputs = bindDialogueInputs(dialogue.textVariables, supplied);
    assert.equal(readDialogueBinding(dialogue.textVariables!.队伍, '队伍.队员.0.名称', inputs), member);
    assert.equal(readDialogueBinding(dialogue.textVariables!.补给, '补给.药水.剩余数量', inputs), quantity);
    const binding = action.inputs?.补给;
    assert.ok(typeof binding === 'object' && binding.kind === 'entity-component-field');
    const write = (amount: number) => addDungeonDialogueTomlValue(map, event.entityId, '补给', binding, '药水.剩余数量', amount);
    if (quantity === 0) assert.throws(() => write(-1), /不能小于 0/);
    const afterPut = write(1);
    refreshDialogueTomlInput(inputs, '补给', afterPut);
    assert.equal(readDialogueBinding(dialogue.textVariables!.补给, '补给.药水.剩余数量', inputs), quantity + 1);
    assert.equal(readDungeonDialogueComponentInput(map, event.entityId, '补给', binding), afterPut);
    write(-1);
  }
  assert.throws(() => readDungeonDialogueComponentInput(map, 'room-supply-box-west-interact', '补给', {
    kind: 'entity-component-field', entity: 'specified', entityId: 'room-supply-box-west',
    component: 'entity-data', path: ['missing'],
  }), /补给.*room-supply-box-west.*找不到字段/);
});
