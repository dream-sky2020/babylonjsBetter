import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { groupInputHintKeys, inputHintAtlases, INPUT_HINT_TILE_SIZE, readInputHintRows } from '../../../../core/ui/inputHints.ts';
import { defineLabAction, LabActionDispatcher } from '../../../kit/actions/LabActionDispatcher.ts';
import { LabKeyboardRouter } from '../../../kit/keyboard/LabKeyboardRouter.ts';
import { collectInputHintRows } from './inputHintRows.ts';

test('the HUD follows rebinding, key ownership and the action lock', () => {
  const keyboard = new LabKeyboardRouter(null);
  const actions = new LabActionDispatcher(keyboard);
  const interact = defineLabAction('interact', '交互');
  const choose = defineLabAction('choose', '选择');
  const unregister = actions.register(interact, 'player', () => ({ status: 'handled' }));
  actions.register(choose, 'dialogue', () => ({ status: 'handled' }));
  const binding = keyboard.register({ id: 'player', label: 'Player', keys: ['KeyE'], actionHints: [{ actionId: interact.id }] });
  let choices = ['Digit1'];
  keyboard.register({ id: 'dialogue', label: 'Dialogue', keys: ['Digit1', 'Digit2'], priority: 90,
    actionHints: [{ actionId: choose.id, keys: () => choices }] });
  const rows = () => collectInputHintRows(keyboard, actions);
  assert.deepEqual(rows().map(({ id, keys }) => [id, keys]), [['choose', ['Digit1']], ['interact', ['KeyE']]]);
  binding.setKeys(['KeyF']);
  assert.deepEqual(rows().find(row => row.id === interact.id)?.keys, ['KeyF']);

  const editor = keyboard.register({ id: 'editor', label: 'Editor', keys: ['KeyF'], priority: 100 });
  assert.equal(rows().some(row => row.id === interact.id), false);
  editor.dispose();

  const lock = keyboard.acquireLock({ ownerId: 'dialogue', allowConsumers: ['dialogue', 'player'], allowActions: [choose.id] });
  choices = ['Digit1', 'Digit2'];
  assert.deepEqual(rows().map(({ id, keys }) => [id, keys]), [['choose', ['Digit1', 'Digit2']]]);
  lock.release();
  keyboard.route({ phase: 'keydown', code: 'KeyF', key: 'f', repeat: false,
    ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, targetKind: 'canvas' });
  assert.deepEqual(rows().find(row => row.id === interact.id)?.pressed, ['KeyF']);
  keyboard.setGlobalEnabled(false);
  assert.deepEqual(rows(), []);
  keyboard.setGlobalEnabled(true);
  unregister();
  assert.equal(rows().some(row => row.id === interact.id), false);
  actions.dispose();
  keyboard.dispose();
});

test('preview rows use glyphs from the original 16px atlases', () => {
  const preset = new URL('../../../../config/uiPreviewPresets/input_hints_default.json', import.meta.url);
  const rows = readInputHintRows(JSON.parse(readFileSync(preset, 'utf8')).previewContext['input-hints.rows']);
  assert.deepEqual(new Set(rows.map(row => row.device)), new Set(['keyboard', 'controller']));
  assert.deepEqual(groupInputHintKeys(rows[0]), [
    { directional: true, keys: ['KeyW', 'KeyA', 'KeyS', 'KeyD'] },
    { directional: true, keys: ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'] },
  ]);
  for (const row of rows) assert(row.keys.every(code => inputHintAtlases[row.device].cells.has(code)));
  assert.deepEqual(inputHintAtlases.keyboard.cells.get('KeyE'), { x: 2, y: 0 });
  assert.deepEqual(inputHintAtlases.keyboard.cells.get('ArrowUp'), { x: 9, y: 4 });
  assert.deepEqual(inputHintAtlases.controller.cells.get('East'), { x: 2, y: 0 });
  for (const atlas of Object.values(inputHintAtlases)) {
    for (const { x, y } of atlas.cells.values()) {
      assert(x * INPUT_HINT_TILE_SIZE < atlas.columns * INPUT_HINT_TILE_SIZE);
      assert(y * INPUT_HINT_TILE_SIZE < atlas.rows * INPUT_HINT_TILE_SIZE);
    }
  }
});

test('movement hints keep their directional slots when another consumer owns a key', () => {
  const keyboard = new LabKeyboardRouter(null);
  const actions = new LabActionDispatcher(keyboard);
  const move = defineLabAction('move', '移动');
  actions.register(move, 'player', () => ({ status: 'handled' }));
  keyboard.register({ id: 'player', label: 'Player', keys: ['KeyW', 'ArrowUp', 'KeyA', 'KeyD', 'KeyS', 'KeyG'],
    actionHints: [{ actionId: move.id, keyLayout: 'directional' }] });
  keyboard.register({ id: 'camera', label: 'Camera', keys: ['KeyW'], priority: 100 });
  const [row] = collectInputHintRows(keyboard, actions);
  assert.deepEqual(groupInputHintKeys(row), [
    { directional: true, keys: [null, 'KeyA', 'KeyS', 'KeyD'] },
    { directional: true, keys: ['ArrowUp', null, null, null] },
    { directional: false, keys: ['KeyG'] },
  ]);
  assert.deepEqual(groupInputHintKeys({ keys: ['KeyW'] }), [{ directional: false, keys: ['KeyW'] }]);
  actions.dispose();
  keyboard.dispose();
});
