import assert from 'node:assert/strict';
import test from 'node:test';
import { LabKeyboardRouter } from '../keyboard/LabKeyboardRouter.ts';
import { defineLabAction, LabActionDispatcher } from './LabActionDispatcher.ts';

test('keyboard and UI actions share a handler and respect overlapping input locks', () => {
  const keyboard = new LabKeyboardRouter(null);
  const actions = new LabActionDispatcher(keyboard);
  const move = defineLabAction<string>('dungeon.move', '移动');
  const next = defineLabAction('dialogue.advance', '继续');
  const input: string[] = [];
  const remove = actions.register(move, 'movement', direction => {
    input.push(direction);
    return { status: 'handled' };
  });
  actions.register(next, 'dialogue', () => ({ status: 'handled' }));
  keyboard.register({ id: 'movement', label: '移动', keys: ['KeyW'],
    onKeyDown: () => actions.dispatch(move, 'keyboard', 'north').status === 'handled' ? 'handled' : 'ignored' });
  const press = { phase: 'keydown', code: 'KeyW', key: 'w', repeat: false, ctrlKey: false,
    shiftKey: false, altKey: false, metaKey: false, targetKind: 'canvas' } as const;
  keyboard.route(press);
  actions.dispatch(move, 'ui', 'east');
  assert.deepEqual(input, ['north', 'east']);
  assert.deepEqual(actions.records.map(record => record.source), ['keyboard', 'ui']);

  const dialogue = keyboard.acquireLock({ ownerId: 'dialogue', label: '对话播放', allowActions: [next.id] });
  assert.deepEqual(keyboard.route(press).handledBy, []);
  assert.deepEqual(actions.dispatch(move, 'ui', 'west'), { status: 'blocked', reason: '对话播放' });
  assert.equal(actions.dispatch(next, 'ui', undefined).status, 'handled');
  const checkpoint = keyboard.acquireLock({ ownerId: 'checkpoint', label: '正在读档' });
  assert.equal(actions.dispatch(next, 'ui', undefined).status, 'blocked');
  checkpoint.release();
  assert.equal(actions.dispatch(next, 'ui', undefined).status, 'handled');
  dialogue.release();
  assert.equal(actions.dispatch(move, 'ui', 'west').status, 'handled');
  assert.deepEqual(input, ['north', 'east', 'west']);

  remove();
  assert.equal(actions.dispatch(move, 'ui', 'west').status, 'ignored');
  assert.deepEqual(actions.getActions().map(action => action.id), [next.id]);
  actions.dispose();
  keyboard.dispose();
});
