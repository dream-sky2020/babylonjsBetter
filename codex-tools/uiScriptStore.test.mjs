import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { uiScriptStore } from './uiScriptStore.ts';

test('script store validates new code and rejects stale writes and invalid paths', async (t) => {
  const root = fs.mkdtempSync(path.resolve('.asset-migration', 'ui-script-test-'));
  const file = 'shared/Test.ts';
  t.after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });
  async function save(code, base = null, name = file, origin = 'http://localhost:1184') {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify({ base, code }))]), {
      method: 'PUT',
      url: '/api/ui-scripts?file=' + name,
      socket: { remoteAddress: '127.0.0.1' },
      headers: { host: 'localhost:1184', origin, 'content-type': 'application/json' },
    });
    let result;
    await uiScriptStore(
      req,
      {
        setHeader() {},
        end(data) {
          result = JSON.parse(data);
        },
      },
      root,
    );
    return result;
  }
  const code =
    "import {UIScript,State} from '@/core/ui-script';export default class Test extends UIScript { @State() count:number=0 }";
  assert.deepEqual(await save(code), { code });
  assert.match((await save(code)).error, /别处修改/);
  assert.match((await save(code.replace('=0', "='wrong'"), code)).error, /number/);
  assert.match((await save(code, null, '../oops.ts')).error, /相对路径/);
  assert.match((await save(code, code, file, 'https://example.org')).error, /来源/);
  assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), code);
});
