import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { labSourceViewer, isLabSource } from './labSourceViewer.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const name = 'modules/combat/turn-manager/turnManager.system.ts';

test('only module source files and shared CSS are served', () => {
  for (const path of [name, 'modules/shared/示例/逻辑.panel.ts', 'modules/a/b.test.mjs', 'kit/styles.css']) {
    assert.equal(isLabSource(path), true, path);
  }
  for (const path of ['modules/a/../x.ts', 'modules/.git/x.ts', 'kit/createLab.ts', 'modules/a/.env.ts',
    'modules/a/data.json', 'modules/a/b.ts?raw', 'modules/a/../../vite.config.ts']) {
    assert.equal(isLabSource(path), false, path);
  }
});

test('dev server emits only scoped changes and reads fresh files without writing', async () => {
  const watcher = new EventEmitter(), server = new EventEmitter(), events = [];
  let handle;
  const plugin = labSourceViewer();
  assert.equal(plugin.apply, 'serve');
  plugin.configureServer({ config: { root }, watcher, httpServer: server,
    ws: { send: event => events.push(event) }, middlewares: { use: fn => { handle = fn; } } });
  for (const event of ['add', 'change', 'unlink']) watcher.emit('all', event, root + 'labs/' + name);
  watcher.emit('all', 'change', root + 'config/uiPreviewPresets/scripts/example.ts');
  assert.deepEqual(events.map(item => item.data), ['add', 'change', 'unlink'].map(event => ({ event, name })));
  server.emit('close');
  assert.equal(watcher.listenerCount('all'), 0);
  async function get(file, method = 'GET', origin = 'same-origin') {
    const url = '/api/lab-module-sources' + (file ? '?file=' + encodeURIComponent(file) : '');
    const res = { statusCode: 200, setHeader() {}, end(body) { this.body = body && JSON.parse(body); } };
    await handle({ url, method, headers: { 'sec-fetch-site': origin } }, res);
    return res;
  }
  assert.ok((await get()).body.includes(name));
  assert.equal((await get(name)).body, await readFile(root + 'labs/' + name, 'utf8'));
  assert.equal((await get('../vite.config.ts')).statusCode, 404);
  assert.equal((await get('modules/missing/none.ts')).statusCode, 404);
  assert.equal((await get(name, 'POST')).statusCode, 403);
  assert.equal((await get(name, 'GET', 'cross-site')).statusCode, 403);
});
