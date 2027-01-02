import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement, useState } from 'react';

test('推动面板选择预设、逐项覆盖、慢放、暂停、拖动和恢复', async () => {
  const server = await createServer({
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true, watch: null, ws: false, hmr: false },
    resolve: { alias: { '@': resolve('.') } },
    optimizeDeps: { noDiscovery: true, include: [] },
    esbuild: { jsx: 'automatic' },
  });
  const dom = new JSDOM('<main></main>');
  const { window } = dom;
  let frame;
  const globals = {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: (callback) => {
      frame = callback;
      return 1;
    },
    cancelAnimationFrame: () => {
      frame = null;
    },
  };
  const before = Object.keys(globals).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  Object.assign(globalThis, globals);
  let root;
  try {
    const { createRoot } = await import('react-dom/client');
    const { PushMotionEditor } = await server.ssrLoadModule('/labs/standalone/shared/PushMotionEditor.tsx');
    let saved;
    function Host() {
      const [value, set] = useState({ entityId: 'demo', receivedPushMode: 'sync', pushPriority: 77 });
      saved = value;
      return createElement(PushMotionEditor, { value, change: set, agent: true, service: true });
    }
    const main = document.querySelector('main');
    root = createRoot(main);
    await act(() => root.render(createElement(Host)));
    const click = (label) =>
      act(() => {
        const el = [...main.querySelectorAll('button')].find((n) => n.textContent === label);
        assert.ok(el, label);
        el.click();
      });
    const set = (el, v) =>
      act(() => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
        el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
      });
    const field = (name) =>
      [...main.querySelectorAll('label')]
        .find((el) => el.querySelector('span')?.textContent === name)
        .querySelector('select,input');
    await act(() => main.querySelector('summary').click());
    await set(field('被推动预设'), 'inertia');
    await click('填入当前预设的全部参数');
    assert.equal(saved.pushGlide, true);
    assert.equal(saved.pushFollow, false);
    await set(field('惯性总格数（含首格）'), '5');
    await set(field('推动曲线'), 'easeIn');
    assert.equal(saved.pushSlideTiles, 5);
    assert.equal(saved.pushCurve, 'easeIn');
    await set(main.querySelector('[aria-label="预览倍速"]'), '0.5');
    await click('播放');
    await act(() => frame(performance.now() + 200));
    const bar = main.querySelector('input[type=range]');
    assert.ok(+bar.value > 0 && +bar.value < 0.25);
    await click('暂停');
    assert.equal(frame, null);
    await set(bar, bar.max);
    assert.match(main.querySelector('svg').getAttribute('aria-label'), /目标位移 5.00/);
    await click('回到起点');
    assert.equal(+bar.value, 0);
    await click('清除参数覆盖');
    assert.deepEqual(saved, { entityId: 'demo', receivedPushMode: 'inertia', pushPriority: 77 });
  } finally {
    if (root) await act(() => root.unmount());
    dom.window.close();
    for (const [k, descriptor] of before)
      if (descriptor) Object.defineProperty(globalThis, k, descriptor);
      else delete globalThis[k];
    await server.close();
  }
});
