import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { act, createElement } from 'react';

test('视觉对象复选框仅更新选中的模型，保留其他对象及 JSON 字段', async () => {
  const server = await createServer({ configFile: false, esbuild: { jsx: 'automatic' },
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  const dom = new JSDOM('<main></main>');
  const previous = { IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT, window: globalThis.window, document: globalThis.document };
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  let root;
  try {
    const { createRoot } = await import('react-dom/client');
    const { VisualObjectsField } = await server.ssrLoadModule('/tools/entity-container-editor/VisualObjectsField.tsx');
    root = createRoot(document.querySelector('main'));
    const original = [
      { name: 'body', kind: 'model', modelPath: 'resources/body.glb' },
      { name: 'shadow', kind: 'sphere', followStackPriority: false },
      { name: 'light', kind: 'point-light' },
    ];
    const render = value => root.render(createElement(VisualObjectsField, { value, onChange: render }));
    await act(async () => render(original));
    const inputs = document.querySelectorAll('input');
    assert.deepEqual([...inputs].map(input => input.checked), [true, false]);
    await act(async () => inputs[0].click());
    const saved = JSON.parse(document.querySelector('textarea').value);
    assert.deepEqual(saved, [{ ...original[0], followStackPriority: false }, ...original.slice(1)]);
    assert.equal(original[0].followStackPriority, undefined);
    await act(async () => render(saved));
    assert.equal(document.querySelector('input').checked, false);
  } finally {
    await act(async () => root?.unmount());
    await server.close();
    dom.window.close();
    Object.assign(globalThis, previous);
  }
});
