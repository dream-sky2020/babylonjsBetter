import assert from 'node:assert/strict';
import test from 'node:test';
import { LabKeyboardRouter, type LabKeyboardRouteInput } from './LabKeyboardRouter.ts';

const keyboardEvent = (code: string): LabKeyboardRouteInput => ({
  phase: 'keydown', code, key: code, repeat: false,
  ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, targetKind: 'canvas',
});

test('按优先级路由，并在 handled + intercept 后阻止低优先级消费者', () => {
  const router = new LabKeyboardRouter(null);
  const calls: string[] = [];
  router.register({ id: 'camera', label: 'Camera', keys: ['KeyW'], priority: 50, onKeyDown: () => { calls.push('camera'); return 'handled'; } });
  router.register({ id: 'player', label: 'Player', keys: ['KeyW'], priority: 75, intercept: true, onKeyDown: () => { calls.push('player'); return 'handled'; } });
  const record = router.route(keyboardEvent('KeyW'));
  assert.deepEqual(calls, ['player']);
  assert.equal(record.interceptedBy, 'player');
  assert.equal(record.decisions[1]?.decision, 'intercepted');
  router.dispose();
});

test('未开启拦截时继续传给低优先级消费者', () => {
  const router = new LabKeyboardRouter(null);
  const calls: string[] = [];
  router.register({ id: 'high', label: 'High', keys: ['KeyA'], priority: 100, intercept: false, onKeyDown: () => { calls.push('high'); return 'handled'; } });
  router.register({ id: 'low', label: 'Low', keys: ['KeyA'], priority: 1, onKeyDown: () => { calls.push('low'); return 'handled'; } });
  router.route(keyboardEvent('KeyA'));
  assert.deepEqual(calls, ['high', 'low']);
  router.dispose();
});

test('原生输入消费者已处理时，低优先级内部拦截不再截断 Babylon 事件', () => {
  const router = new LabKeyboardRouter(null);
  let stopped = false;
  router.register({
    id: 'camera', label: 'Camera', keys: ['KeyW'], priority: 100, intercept: false,
    allowNativePropagation: true, onKeyDown: () => 'handled',
  });
  router.register({
    id: 'player', label: 'Player', keys: ['KeyW'], priority: 75, intercept: true,
    onKeyDown: () => 'handled',
  });
  const record = router.route({ ...keyboardEvent('KeyW'), stopImmediatePropagation: () => { stopped = true; } });
  assert.deepEqual(record.handledBy, ['camera', 'player']);
  assert.equal(record.interceptedBy, 'player');
  assert.equal(stopped, false);
  router.dispose();
});

test('编辑控件默认阻止业务输入', () => {
  const router = new LabKeyboardRouter(null);
  let called = false;
  router.register({ id: 'player', label: 'Player', keys: ['KeyW'], onKeyDown: () => { called = true; return 'handled'; } });
  const record = router.route({ ...keyboardEvent('KeyW'), targetKind: 'input' });
  assert.equal(called, false);
  assert.equal(record.decisions[0]?.decision, 'editing-blocked');
  router.dispose();
});

test('按下后焦点移到编辑控件，松键仍释放玩家状态', () => {
  const router = new LabKeyboardRouter(null);
  const held = new Set<string>();
  router.register({ id: 'player', label: 'Player', keys: ['KeyW'],
    onKeyDown: event => { held.add(event.code); return 'handled'; },
    onKeyUp: event => { held.delete(event.code); return 'handled'; },
  });
  for (const targetKind of ['input', 'textarea', 'select', 'contenteditable'] as const) {
    router.route(keyboardEvent('KeyW'));
    router.route({ ...keyboardEvent('KeyW'), phase: 'keyup', targetKind });
    assert.equal(held.size, 0, targetKind);
  }
  router.dispose();
});

test('失焦、页面隐藏及全局停用通知消费者清理长按状态，销毁移除监听', () => {
  const target = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  Object.assign(target, { document });
  const router = new LabKeyboardRouter(target as unknown as Window);
  let resets = 0;
  router.register({ id: 'player', label: 'Player', keys: ['KeyW'], onInputReset: () => { resets++; } });
  router.route(keyboardEvent('KeyW'));
  target.dispatchEvent(new Event('blur'));
  assert.equal(router.pressed.size, 0);
  assert.equal(resets, 1);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(resets, 2);
  router.setGlobalEnabled(false);
  assert.equal(resets, 3);
  assert.equal(router.getOwner('KeyW'), null);
  router.dispose();
  target.dispatchEvent(new Event('blur'));
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(resets, 3);
});

test('相同优先级保持注册顺序', () => {
  const router = new LabKeyboardRouter(null);
  router.register({ id: 'first', label: 'First', keys: ['KeyE'], priority: 50 });
  router.register({ id: 'second', label: 'Second', keys: ['KeyE'], priority: 50 });
  assert.equal(router.getOwner('KeyE')?.id, 'first');
  router.dispose();
});

test('可释放输入锁阻止未获准消费者，并在释放后恢复原所有权', () => {
  const router = new LabKeyboardRouter(null);
  let calls = 0;
  router.register({ id: 'player', label: 'Player', keys: ['KeyW'], onKeyDown: () => { calls += 1; return 'handled'; } });
  const lock = router.acquireLock({ ownerId: 'transition', label: '地图传送' });
  assert.equal(router.getOwner('KeyW'), null);
  router.route(keyboardEvent('KeyW'));
  assert.equal(calls, 0);
  assert.equal(router.getLocks()[0]?.ownerId, 'transition');
  lock.release();
  assert.equal(router.getOwner('KeyW')?.id, 'player');
  router.route(keyboardEvent('KeyW'));
  assert.equal(calls, 1);
  router.dispose();
});
