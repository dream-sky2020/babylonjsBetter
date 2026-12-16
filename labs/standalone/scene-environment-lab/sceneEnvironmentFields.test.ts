import test from 'node:test';
import assert from 'node:assert/strict';
import { environmentFields, applyEnvironmentFields, applyEnvironmentBatchFields, commonEnvironmentFields, fieldValue, formatField, environmentTarget } from './sceneEnvironmentFields.ts';
import { parseSceneEnvironmentPresetLibrary } from '../../../core/scene/sceneEnvironment.parser.ts';
import { editSceneEnvironmentDeclaration, prepareSceneEnvironmentDeclaration } from '../../../core/scene/sceneEnvironment.catalog.ts';
import { DocumentHistory } from '../../../core/scene-editor/DocumentHistory.ts';
import { addEnvironmentObject, type EnvironmentObjectKind } from './sceneEnvironmentObjects.ts';
import { modelAssetMenuEntries } from './modelAssetMenu.ts';
const raw = { base: { presetKey: 'base', name: 'Base', clearColor: '#000000', objects: [{ id: 'o', name: 'Box', color: '#ffffff', position: [0, 0, 0], geometry: { primitive: 'box', width: 1, height: 2, depth: 3 } }], models: [{ id: 'm', name: 'Model', modelPath: '/resources/a.glb', position: [0, 0, 0] }], lights: [
  { id: 'h', name: 'Hemi', intensity: 1, color: '#ffffff', light: { primitive: 'hemispheric', direction: [0, 1, 0], groundColor: '#000000' } },
  { id: 'd', name: 'Sun', intensity: 1, color: '#ffffff', light: { primitive: 'directional', direction: [0, -1, 0] } },
  { id: 'p', name: 'Point', intensity: 1, color: '#ffffff', light: { primitive: 'point', position: [0, 2, 0] } },
] }, child: { presetKey: 'child', name: 'Child', extendsPresetKey: 'base' } };
test('prepared scene edits reuse the current resolution and validate inherited candidates before commit', () => {
  const current = parseSceneEnvironmentPresetLibrary(raw);
  const edited = structuredClone(current.base); edited.objects[0].position = [5, 6, 7];
  const prepared = prepareSceneEnvironmentDeclaration(raw, 'base', edited, current);
  assert.equal(prepared.declarations.child, raw.child);
  assert.deepEqual(prepared.library.child.objects[0].position, [5, 6, 7]);
  assert.deepEqual(current.child.objects[0].position, [0, 0, 0]);
  edited.objects[0].parentId = 'object:missing';
  assert.throws(() => prepareSceneEnvironmentDeclaration(raw, 'base', edited, current));
  assert.deepEqual(raw.base.objects[0].position, [0, 0, 0]);
});
test('right-click object templates create valid, unique scene declarations', () => {
  let preset = parseSceneEnvironmentPresetLibrary(raw).child;
  const kinds: EnvironmentObjectKind[] = ['ground', 'box', 'cylinder', 'model', 'hemispheric', 'directional', 'point', 'box'];
  const selected = new Set<string>();
  for (const kind of kinds) {
    const result = addEnvironmentObject(preset, kind, kind === 'model' ? '/resources/Model/GLB/artist_t4kum/ClosedBoxes/ClosedBox02.glb' : undefined);
    assert.ok(!selected.has(result.selectedId));
    selected.add(result.selectedId);
    preset = parseSceneEnvironmentPresetLibrary(editSceneEnvironmentDeclaration(raw, 'child', result.preset)).child;
  }
  assert.equal(preset.objects.length, raw.base.objects.length + 4);
  assert.equal(preset.models.length, raw.base.models.length + 1);
  assert.equal(preset.lights.length, raw.base.lights.length + 3);
  assert.equal(raw.child.extendsPresetKey, 'base');
});
test('model menu keeps distinct files and collapses shared public directories', () => {
  const chosen: string[] = [];
  const entries = modelAssetMenuEntries([
    '/resources/Model/GLB/artist_t4kum/ClosedBoxes/ClosedBox01.glb',
    '/resources/Model/GLB/artist_t4kum/ClosedBoxes/ClosedBox02.glb',
    '/resources/Model/Characters/Hero/hero.gltf',
  ], path => chosen.push(path));
  assert.deepEqual(entries.map(item => 'label' in item ? item.label : ''), ['Characters / Hero', 'GLB / artist_t4kum / ClosedBoxes']);
  const glb = entries.find(item => 'label' in item && item.label === 'GLB / artist_t4kum / ClosedBoxes');
  assert.ok(glb && 'children' in glb);
  const children = typeof glb.children === 'function' ? glb.children() : glb.children ?? [];
  assert.deepEqual(children.map(item => 'label' in item ? item.label : ''), ['ClosedBox01.glb', 'ClosedBox02.glb']);
  const leaf = children[1];
  if (leaf && 'action' in leaf) leaf.action?.();
  assert.deepEqual(chosen, ['/resources/Model/GLB/artist_t4kum/ClosedBoxes/ClosedBox02.glb']);
  const flat = modelAssetMenuEntries(['/resources/Model/GLB/artist_t4kum/ClosedBoxes/ClosedBox01.glb'], () => {});
  assert.equal('label' in flat[0] ? flat[0].label : '', 'ClosedBox01.glb');
});
test('applicable fields come from explicit declaration variants including scene and all light types', () => {
  const p = parseSceneEnvironmentPresetLibrary(raw).base;
  const paths = (id: string | null) => environmentFields(p, id, []).map(f => f.path);
  assert.deepEqual(paths(null), ['name', 'clearColor', 'renderWarmup.enabled']);
  assert.ok(paths('object:o').includes('geometry.depth')); assert.ok(!paths('object:o').includes('geometry.diameterTop'));
  assert.ok(paths('model:m').includes('animation.autoplay')); assert.ok(paths('model:m').includes('transparencyPolicy'));
  assert.ok(paths('light:h').includes('light.groundColor')); assert.ok(!paths('light:h').some(p => p.startsWith('shadow')));
  assert.ok(paths('light:d').includes('light.direction')); assert.ok(!paths('light:d').includes('light.range'));
  assert.ok(paths('light:p').includes('light.range')); assert.ok(!paths('light:p').includes('light.direction'));
});
test('render warmup defaults off, inherits and persists explicit overrides through the editor', () => {
  const initial = parseSceneEnvironmentPresetLibrary(raw);
  assert.equal(initial.base.renderWarmup, undefined);
  const enabled = { ...raw, base: { ...raw.base, renderWarmup: { enabled: true } } };
  const resolved = parseSceneEnvironmentPresetLibrary(enabled);
  assert.equal(resolved.child.renderWarmup?.enabled, true);
  const fields = environmentFields(resolved.child, null, []).filter(field => field.path === 'renderWarmup.enabled');
  const edited = applyEnvironmentFields(resolved.child, null, fields, { 'renderWarmup.enabled': 'false' });
  const prepared = prepareSceneEnvironmentDeclaration(enabled, 'child', edited, resolved);
  assert.equal(prepared.library.child.renderWarmup?.enabled, false);
  assert.equal(prepared.library.base.renderWarmup?.enabled, true);
  assert.deepEqual(prepared.declarations.child.renderWarmup, { enabled: false });
  const cleared = applyEnvironmentFields(edited, null, fields, { 'renderWarmup.enabled': '' });
  assert.equal(cleared.renderWarmup, undefined);
  for (const value of [null, {}, { enabled: 'true' }, { enabled: 1 }]) {
    assert.throws(() => parseSceneEnvironmentPresetLibrary({ ...raw, base: { ...raw.base, renderWarmup: value } }), /renderWarmup/);
  }
});
test('geometry field edits validate, preserve IDs, retain inheritance and participate in undo/redo', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).child;
  const fields = environmentFields(preset, 'object:o', []);
  const values = Object.fromEntries(fields.map(f => [f.path, formatField(fieldValue(environmentTarget(preset, 'object:o'), f.path), f.type)]));
  assert.throws(() => applyEnvironmentFields(preset, 'object:o', fields, { ...values, 'geometry.width': '-2' }));
  assert.throws(() => applyEnvironmentFields(preset, 'object:o', fields, { ...values, position: '[null,0,0]' }));
  assert.throws(() => applyEnvironmentFields(preset, 'object:o', fields, { ...values, color: '#ffffffff' }));
  const edited = applyEnvironmentFields(preset, 'object:o', fields, { ...values, 'geometry.width': '8' });
  const declarations = editSceneEnvironmentDeclaration(raw, 'child', edited);
  assert.deepEqual(declarations.base, raw.base); assert.equal(declarations.child.extendsPresetKey, 'base');
  assert.equal(declarations.child.lights, undefined); assert.equal(edited.objects[0].id, 'o');
  const history = new DocumentHistory(raw as typeof declarations, () => {});
  history.set(declarations); history.undo(); assert.deepEqual(history.value, raw);
  history.redo(); assert.deepEqual(history.value, declarations);
  assert.equal((parseSceneEnvironmentPresetLibrary(history.value).child.objects[0].geometry as { width: number }).width, 8);
});
test('non-light edits keep explicit inherited lightShadowOverrides intact', () => {
  const declarations = { ...raw, child: { ...raw.child, lights: raw.base.lights, lightShadowOverrides: { d: { qualityPresetKey: 'compact-standard' } } } };
  const preset = parseSceneEnvironmentPresetLibrary(declarations).child;
  const edited = editSceneEnvironmentDeclaration(declarations, 'child', { ...preset, name: 'Renamed' });
  assert.deepEqual(edited.child.lightShadowOverrides, declarations.child.lightShadowOverrides);
  const lights = preset.lights.map(light => ({ ...light, intensity: 2 }));
  const changed = editSceneEnvironmentDeclaration(declarations, 'child', { ...preset, lights });
  assert.equal(changed.child.lightShadowOverrides, undefined);
  const sun = parseSceneEnvironmentPresetLibrary(changed).child.lights.find(light => light.id === 'd');
  assert.equal(sun && 'shadow' in sun ? sun.shadow?.qualityPresetKey : undefined, 'compact-standard');
});
test('batch fields intersect declared properties and update only changed axes in one history entry', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).base;
  const ids = ['object:o', 'model:m'];
  const paths = commonEnvironmentFields(preset, ids, []).map(field => field.path);
  assert.ok(paths.includes('position')); assert.ok(paths.includes('scaling'));
  assert.ok(!paths.includes('name')); assert.ok(!paths.includes('modelPath')); assert.ok(!paths.includes('geometry.width'));
  assert.equal(commonEnvironmentFields(preset, ['light:d', 'light:p'], []).find(field => field.path === 'light.position')?.optional, false);
  const next = applyEnvironmentBatchFields(preset, ids, {}, { position: { 0: '5' } }, []);
  assert.deepEqual(next.objects[0].position, [5, 0, 0]);
  assert.deepEqual(next.models[0].position, [5, 0, 0]);
  assert.deepEqual(preset.objects[0].position, [0, 0, 0]);
  assert.throws(() => applyEnvironmentBatchFields(preset, ids, {}, { position: { 1: '' } }, []));
  assert.throws(() => applyEnvironmentBatchFields(preset, ids, { 'geometry.width': '4' }, {}, []));
  const history = new DocumentHistory(preset, () => {});
  history.set(next); history.undo(); assert.deepEqual(history.value, preset);
});

test('array edits round trip as a single model and reject invalid counts', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).base;
  const fields = environmentFields(preset, 'model:m', []).filter(f => f.path.startsWith('array.'));
  const edited = applyEnvironmentFields(preset, 'model:m', fields, { 'array.count': '[4,1,3]', 'array.anchor': 'center', 'array.gap': '[0.5,0,0]' });
  const library = parseSceneEnvironmentPresetLibrary(JSON.parse(JSON.stringify(editSceneEnvironmentDeclaration(raw, 'base', edited))));
  assert.equal(library.child.models.length, 1);
  assert.deepEqual(library.child.models[0].array?.count, [4, 1, 3]);
  assert.equal(applyEnvironmentFields(edited, 'model:m', fields, {}).models[0].array, undefined);
  for (const count of ['[0,1,2]', '[1.5,1,1]', '[33,1,33]']) {
    const invalid = applyEnvironmentFields(preset, 'model:m', fields, { 'array.count': count });
    assert.throws(() => parseSceneEnvironmentPresetLibrary({ base: invalid }), /阵列数量/);
  }
});

test('grid snaps in parent axes with an offset, while disabled axes stay free', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).base;
  const fields = environmentFields(preset, 'model:m', []).filter(f => ['position','grid.step','grid.origin'].includes(f.path));
  const next = applyEnvironmentFields(preset, 'model:m', fields, { position: '[-2.8,0.125,2.2]', 'grid.step': '[2,0,2]', 'grid.origin': '[1,0,1]' });
  assert.deepEqual(next.models[0].position, [-3,.125,3]);
  assert.deepEqual(applyEnvironmentBatchFields(next, ['model:m'], {}, { position: { 0: '4.7' } }, []).models[0].position, [5,.125,3]);
});

test('reject invalid grid, UV and multipart layouts', () => {
  for (const extra of [{ grid:{ step:[-1,0,1] } },{ uvTile:{u:0,v:2} },{ array:{mode:'wall',count:[2,1,1]} },{ array:{mode:'nine',count:[4,1,2]} },{ array:{mode:'nine',count:[4,1,4],parts:{nearLeft:'x.txt'}} }]) {
    assert.throws(() => parseSceneEnvironmentPresetLibrary({ base:{...raw.base,models:[{...raw.base.models[0],...extra}]} }));
  }
});

test('changing other fields preserves half-cell pivots after resizing one edge', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).base;
  preset.models[0].grid = { step: [2,0,2] };
  preset.models[0].position = [1,0,1];
  const edited = applyEnvironmentBatchFields(preset, ['model:m'], {}, { position: { 2: '3.8' } }, []);
  assert.deepEqual(edited.models[0].position, [1,0,4]);
});

test('single-model nine slice survives field editing and rejects invalid borders and slots', () => {
  const preset = parseSceneEnvironmentPresetLibrary(raw).base;
  const fields = environmentFields(preset, 'model:m', []).filter(f => f.path.startsWith('array.'));
  const values = { 'array.mode':'slice', 'array.fill':'stretch', 'array.count':'[4,1,5]',
    'array.borders.left':'12', 'array.borders.right':'15', 'array.borders.near':'18', 'array.borders.far':'19' };
  const parse = (patch:Record<string,string>) => parseSceneEnvironmentPresetLibrary({
    base:applyEnvironmentFields(preset,'model:m',fields,{...values,...patch}),
  }).base.models[0].array;
  assert.equal(parse({})?.fill,'stretch');
  assert.deepEqual(parse({})?.borders,{left:12,right:15,near:18,far:19});
  assert.throws(()=>parse({'array.borders.left':'85'}),/100%/);
  assert.throws(()=>parse({'array.count':'[3,2,3]'}),/九宫格/);
  assert.throws(()=>parse({'array.parts.near':'bad.glb'}),/切片/);
});
