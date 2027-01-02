import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { migrateVisualObjects } from '../map-document/dungeonMapDocument.visualMigration.ts';
import {
  parseDungeonMapDocumentV3,
  encodeDungeonMapDocumentV3,
} from '../map-document/dungeonMapDocument.storageV3.ts';
import { readDungeonEntityVisuals } from '../dungeon-visual-object/dungeonVisualDocument.ts';
import { parseVisualCollection, visualDeclarations, type VisualObjectDefinition } from './visualObjects.ts';
import { addEnvironmentObject } from '../scene-environment-editor/sceneEnvironmentObjects.ts';
import { environmentFields } from '../scene-environment-editor/sceneEnvironmentFields.ts';

test('V1 uses stable local IDs, grid compensation, unlit colors and model scales', () => {
  const original = JSON.parse(readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json', 'utf8'));
  const row = original.components['visual-objects'].find(
    (r: { entityId: string }) => r.entityId === 'push-multi-crate',
  );
  row.version = 1;
  row.objects = [
    {
      name: 'x',
      kind: 'sphere',
      diameter: 2,
      offset: [1, 0, 0],
      color: '#ffffff',
      enabled: false,
      followStackPriority: false,
    },
    { name: 'm', kind: 'model', modelPath: 'resources/a.glb', offset: [0, 0, 1], scale: 3 },
    { name: 'light', kind: 'point-light', intensity: 1, range: 2, offset: [0, 0, 0], color: '#ffffff' },
  ];
  const doc = parseDungeonMapDocumentV3(original);
  assert.equal(row.version, 1);
  migrateVisualObjects(original);
  assert.equal(row.version, 2);
  assert.equal(row.display.compensation, 'grid');
  assert.equal(row.display.followFacing, false);
  assert.equal(row.objects[0].id, 'x');
  assert.equal(row.objects[0].enabled, false);
  assert.equal(row.objects[0].followStackPriority, false);
  assert.equal(row.objects[0].material.mode, 'unlit');
  assert.deepEqual(row.objects[1].scaling, [3, 3, 3]);
  assert.deepEqual(row.objects[2].light, { primitive: 'point', position: [0, 0, 0], range: 2 });
  assert.deepEqual(
    encodeDungeonMapDocumentV3(doc).components['visual-objects'],
    original.components['visual-objects'],
  );
});

test('all shipped maps round trip V2 visuals and local state references', () => {
  const base = 'config/dungeonMapPresets/';
  for (const file of readdirSync(base).filter((f) => f.endsWith('.json') && f !== 'index.json')) {
    const json = JSON.parse(readFileSync(base + file, 'utf8'));
    const doc = parseDungeonMapDocumentV3(json);
    const rows = json.components['visual-objects'] ?? [];
    assert.ok(rows.every((row: { version: number }) => row.version === 2));
    assert.deepEqual(readDungeonEntityVisuals(doc).errors, [], file);
    assert.deepEqual(encodeDungeonMapDocumentV3(doc).components['visual-objects'] ?? [], rows, file);
  }
});

test('scene and entity declarations share sphere fields, validate hierarchy and preserve material', () => {
  const original: VisualObjectDefinition[] = [
    {
      kind: 'geometry',
      id: 'child',
      name: '箱',
      parentId: 'root',
      position: [1, 0, 0],
      geometry: { primitive: 'box', width: 2, height: 1, depth: 2 },
      color: '#ffaa00',
      material: { mode: 'unlit', alpha: 0.7 },
    },
    { kind: 'transform', id: 'root', name: '根', position: [0, 2, 0] },
  ];
  const scene = parseVisualCollection(original);
  assert.equal(scene.objects[0].parentId, 'transform:root');
  assert.equal(scene.objects[0].material?.alpha, 0.7);
  const added = addEnvironmentObject(scene, 'sphere', undefined, 'transform:root');
  assert.ok(environmentFields(added.preset, added.selectedId, []).some((f) => f.path === 'geometry.diameter'));
  const restored = visualDeclarations(added.preset);
  assert.equal(restored.find((o) => o.id === 'child')?.parentId, 'root');
  assert.doesNotThrow(() => parseVisualCollection(restored));
  assert.throws(() => parseVisualCollection([original[0]]), /父节点/);
  assert.throws(() => parseVisualCollection([original[0], { ...original[1], parentId: 'child' }]), /循环/);
  assert.throws(() => parseVisualCollection([...original, original[0]]), /重复/);
});
