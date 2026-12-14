import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { LabViewportManager } from '../labViewportManager.ts';
import { defineLabMemoryType, defineLabSharedData, LabMemoryRegistry } from './LabMemory.ts';
import { createLabMemoryTable } from './labMemoryTable.ts';
import { collectSharedDataRows } from './flattenSharedData.ts';
import { compileFieldSql } from './compileFieldSql.ts';

test('the field spreadsheet filters and samples at the chosen frame interval while visible', async () => {
  const dom = new JSDOM('<div class="lab-host"><main><canvas></canvas></main></div>');
  let nextFrame = 0;
  const frames = new Map();
  const advanceFrame = () => {
    const pending = [...frames.values()];
    frames.clear();
    for (const callback of pending) callback();
  };
  const globals = {
    document: dom.window.document,
    MutationObserver: dom.window.MutationObserver,
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const original = Object.fromEntries(Object.keys(globals).map(key => [key, globalThis[key]]));
  Object.assign(globalThis, globals);
  const viewport = new LabViewportManager(
    document.querySelector('main'), document.querySelector('canvas'), { setInputEnabled() {} }, () => {},
  );
  const memory = new LabMemoryRegistry();
  const scope = memory.scope('test-module');
  const define = (key, value) => defineLabSharedData({
    key, label: key, type: defineLabMemoryType(key, () => true), create: () => value, inspect: data => data,
  });
  const obstacle = scope.acquire(define('obstacle', { states: new Map([['room-contact-barrier', true]]) }));
  scope.acquire(define('counter', 42));
  scope.acquire(define('path', { items: Array.from({ length: 202 }, (_, index) => ({ tile: index })) }));
  const details = createLabMemoryTable(viewport, memory, () => {});
  const layer = id => document.querySelector(`[data-viewport-layer="${id}"]`);
  const click = (root, label) => {
    const control = [...root.querySelectorAll('button')].find(button =>
      button.textContent === label || button.getAttribute('aria-label') === label);
    assert.ok(control, `missing button: ${label}`);
    control.click();
  };
  const values = root => [...root.querySelectorAll('tbody tr')].map(row => [...row.cells].slice(1).map(cell => cell.textContent));

  try {
    details.open();
    const originalTable = layer('lab:memory-table');
    click(originalTable, '查看 obstacle 的数据');
    click(originalTable, '打开字段表格');
    const spreadsheet = layer('lab:memory-spreadsheet');
    assert.equal(originalTable.hidden, true);
    assert.equal(spreadsheet.hidden, false);
    assert.deepEqual(values(spreadsheet).slice(0, 2), [['值', '42'], ['states["room-contact-barrier"]', 'true']]);
    assert.equal(values(spreadsheet).length, 200);
    click(spreadsheet, '下一页');
    assert.deepEqual(values(spreadsheet).at(-1), ['items[201].tile', '201']);

    const search = spreadsheet.querySelector('input[type="search"]');
    search.value = 'room-contact-barrier';
    search.dispatchEvent(new dom.window.Event('input'));
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'true']]);
    obstacle.replace({ states: new Map([['room-contact-barrier', false]]) });
    click(spreadsheet, '刷新数据');
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);

    const mode = spreadsheet.querySelector('select[aria-label="字段筛选方式"]');
    mode.value = 'formula';
    mode.dispatchEvent(new dom.window.Event('change'));
    const formula = spreadsheet.querySelector('input[aria-label="字段筛选公式"]');
    const filter = source => {
      formula.value = source;
      formula.dispatchEvent(new dom.window.Event('input'));
    };
    filter('{key} == "obstacle" && {path} == "states[\\"room-contact-barrier\\"]" && {value} == false');
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);
    filter('each [key] = "obstacle" and [path] = "states[""room-contact-barrier""]" and not [value]');
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);
    filter('each [key] = "path" and [type] = "number" and ([value] > 201 or ([value] >= 200 and [value] <> 202))');
    assert.deepEqual(values(spreadsheet), [['items[200].tile', '200'], ['items[201].tile', '201']]);
    filter('each [unknown] = 42');
    assert.equal(formula.getAttribute('aria-invalid'), 'true');
    assert.match(spreadsheet.querySelector('.lab-memory-spreadsheet-formula-status').textContent, /^第 6 列/);
    filter('{value} == "42"');
    assert.ok(spreadsheet.textContent.includes('没有匹配的字段'));
    filter('{value} === 42');
    assert.equal(formula.getAttribute('aria-invalid'), 'true');
    assert.match(spreadsheet.querySelector('.lab-memory-spreadsheet-formula-status').textContent, /第 \d+ 列/);

    filter('each [key] = "obstacle" and not [value]');
    mode.value = 'sql';
    mode.dispatchEvent(new dom.window.Event('change'));
    const sql = spreadsheet.querySelector('textarea[aria-label="共享字段 SQL 查询"]');
    const query = source => {
      sql.value = source;
      sql.dispatchEvent(new dom.window.Event('input'));
    };
    const columns = () => [...spreadsheet.querySelectorAll('thead th')].map(cell => cell.textContent);
    const sqlValues = () => [...spreadsheet.querySelectorAll('tbody tr')].map(row => [...row.cells].map(cell => cell.textContent));
    const obstacleQuery = `SELECT value, path FROM shared_fields
      WHERE key = 'obstacle' AND path = 'states["room-contact-barrier"]' AND value = FALSE;`;
    query(obstacleQuery);
    assert.deepEqual(columns(), ['value', 'path']);
    assert.deepEqual(sqlValues(), [['false', 'states["room-contact-barrier"]']]);
    query("select * from SHARED_FIELDS where type = 'number' and value >= 200");
    assert.deepEqual(columns(), ['key', 'label', 'path', 'value', 'type']);
    assert.deepEqual(sqlValues().at(-1), ['path', 'path', 'items[201].tile', '201', 'number']);
    query("SELECT path, value FROM shared_fields WHERE type = 'number' ORDER BY value DESC LIMIT 10");
    assert.deepEqual(columns(), ['path', 'value']);
    assert.deepEqual(sqlValues(), Array.from({ length: 10 }, (_, index) =>
      [`items[${201 - index}].tile`, String(201 - index)]));
    assert.ok(spreadsheet.textContent.includes('共 10 行'));
    query('SELECT key, COUNT(*) AS field_count FROM shared_fields GROUP BY key ORDER BY field_count DESC, key');
    assert.deepEqual(columns(), ['key', 'field_count']);
    assert.deepEqual(sqlValues(), [['path', '202'], ['counter', '1'], ['obstacle', '1']]);
    query('SELECT key, COUNT(*) AS field_count FROM shared_fields GROUP BY key HAVING COUNT(*) > 10 ORDER BY field_count DESC LIMIT 1');
    assert.deepEqual(columns(), ['key', 'field_count']);
    assert.deepEqual(sqlValues(), [['path', '202']]);
    query('SELECT DISTINCT key FROM shared_fields ORDER BY key DESC LIMIT 2');
    assert.deepEqual(columns(), ['key']);
    assert.deepEqual(sqlValues(), [['path'], ['obstacle']]);
    query("SELECT DISTINCT key FROM shared_fields WHERE key LIKE 'ob%' AND path LIKE '%contact%'");
    assert.deepEqual(sqlValues(), [['obstacle']]);
    query("SELECT DISTINCT key FROM shared_fields WHERE key IN ('path', 'counter') ORDER BY key");
    assert.deepEqual(sqlValues(), [['counter'], ['path']]);
    query("SELECT SUM(value) AS total, AVG(value) AS mean FROM shared_fields WHERE key = 'path'");
    assert.deepEqual(sqlValues(), [['20301', '100.5']]);
    query('SELECT value FROM shared_fields WHERE value = 500');
    assert.deepEqual(columns(), ['value']);
    assert.equal(spreadsheet.querySelector('tbody td').colSpan, 1);
    query('SELECT unknown FROM shared_fields');
    assert.equal(sql.getAttribute('aria-invalid'), 'true');
    assert.match(spreadsheet.querySelector('#lab-memory-sql-status').textContent, /未知字段/);
    query(obstacleQuery);
    obstacle.replace({ states: new Map([['room-contact-barrier', true]]) });
    click(spreadsheet, '刷新数据');
    assert.deepEqual(sqlValues(), [['没有匹配的字段。']]);
    obstacle.replace({ states: new Map([['room-contact-barrier', false]]) });
    click(spreadsheet, '刷新数据');

    mode.value = 'formula';
    mode.dispatchEvent(new dom.window.Event('change'));
    assert.equal(formula.value, 'each [key] = "obstacle" and not [value]');
    assert.deepEqual(columns(), ['共享数据', '字段路径', '当前值']);
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);
    mode.value = 'search';
    mode.dispatchEvent(new dom.window.Event('change'));
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);

    const autoRefresh = spreadsheet.querySelector('input[type="checkbox"]');
    const interval = spreadsheet.querySelector('input[aria-label="刷新帧间隔"]');
    assert.equal(autoRefresh.checked, false);
    assert.equal(interval.value, '60');
    assert.equal(interval.disabled, true);
    autoRefresh.click();
    interval.value = '2';
    interval.dispatchEvent(new dom.window.Event('change'));
    const heldRow = spreadsheet.querySelector('tbody tr');
    advanceFrame();
    advanceFrame();
    assert.equal(spreadsheet.querySelector('tbody tr'), heldRow);
    const scroll = spreadsheet.querySelector('.lab-memory-spreadsheet-scroll');
    scroll.scrollTop = 30;
    obstacle.current.states.set('room-contact-barrier', true);
    advanceFrame();
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'false']]);
    advanceFrame();
    assert.deepEqual(values(spreadsheet), [['states["room-contact-barrier"]', 'true']]);
    assert.equal(scroll.scrollTop, 30);
    interval.value = '0';
    interval.dispatchEvent(new dom.window.Event('change'));
    assert.equal(interval.value, '1');
    scope.acquire(define('new-obstacle', { 'room-contact-barrier': 'new' }));
    advanceFrame();
    assert.ok(spreadsheet.textContent.includes('new-obstacle'));
    autoRefresh.click();
    assert.equal(frames.size, 0);
    autoRefresh.click();
    assert.equal(frames.size, 1);
    click(spreadsheet, '返回数据表');
    await Promise.resolve();
    assert.equal(frames.size, 0);
    assert.equal(spreadsheet.hidden, true);
    assert.equal(originalTable.hidden, false);
    assert.equal(originalTable.querySelector('[aria-pressed="true"]').getAttribute('aria-label'), '查看 obstacle 的数据');
  } finally {
    details.dispose();
    viewport.dispose();
    memory.dispose();
    Object.assign(globalThis, original);
    dom.window.close();
  }
});

test('SQL applies condition precedence, preserves typed values and accepts only one read-only query', () => {
  const row = { key: "player's status", label: '状态', path: 'hp', value: null, type: 'null' };
  const matches = (condition, fields = row) =>
    compileFieldSql(`SELECT value FROM shared_fields WHERE ${condition}`).run([fields], item => item).length === 1;
  assert.equal(matches("key = 'player''s status' AND value IS NULL OR path = 'mana'"), true);
  assert.equal(matches("key = 'player''s status' AND (value IS NOT NULL OR path = 'mana')"), false);
  assert.equal(matches('NOT value = 1'), false);
  assert.equal(matches("value = '42'", { ...row, value: 42 }), false);
  assert.equal(matches('value = 42', { ...row, value: 42 }), true);
  assert.throws(() => compileFieldSql('SELECT value FROM other_fields'), /SHARED_FIELDS/);
  assert.throws(() => compileFieldSql('SELECT *, value FROM shared_fields'));
  assert.throws(() => compileFieldSql('SELECT value FROM shared_fields; DELETE FROM shared_fields'));
});

test('SQL sorts by multiple fields before limiting and leaves original row order intact', () => {
  const row = { key: 'player', label: '状态', type: 'number' };
  const rows = [
    { ...row, path: 'b', value: 10 },
    { ...row, path: 'a', value: 10 },
    { ...row, path: 'c', value: 2 },
    { ...row, path: 'd', value: null },
  ];
  const paths = clause => compileFieldSql(`SELECT path FROM shared_fields ${clause}`)
    .run(rows, fields => fields).map(([path]) => path);
  assert.deepEqual(paths('WHERE TRUE ORDER BY value DESC, path ASC LIMIT 2'), ['a', 'b']);
  assert.deepEqual(paths('ORDER BY value, path'), ['c', 'a', 'b', 'd']);
  assert.deepEqual(paths('LIMIT 2'), ['b', 'a']);
  assert.deepEqual(paths('ORDER BY value DESC LIMIT 0'), []);
  for (const invalid of ['-1', '1.5', '9007199254740992', '']) {
    assert.throws(() => paths(`LIMIT ${invalid}`), /LIMIT 需要非负整数/);
  }
});

test('SQL groups typed values and computes aggregates after WHERE and before ORDER BY and LIMIT', () => {
  const row = { key: 'player', label: '状态', path: 'hp' };
  const rows = [
    { ...row, value: 5, type: 'number' },
    { ...row, value: 15, type: 'number' },
    { ...row, value: '8', type: 'string' },
    { ...row, value: null, type: 'null' },
    { ...row, key: 'other', value: 24, type: 'number' },
  ];
  const run = query => compileFieldSql(query).run(rows, fields => fields);
  assert.deepEqual(run("SELECT key, COUNT(*), COUNT(value), SUM(value), AVG(value) FROM shared_fields WHERE key = 'player' GROUP BY key"),
    [['player', 4, 3, 20, 10]]);
  assert.deepEqual(run('SELECT key, SUM(value) AS total FROM shared_fields GROUP BY key ORDER BY SUM(value) DESC LIMIT 1'),
    [['other', 24]]);
  assert.deepEqual(run("SELECT COUNT(*), COUNT(value), SUM(value), AVG(value) FROM shared_fields WHERE key = 'missing'"),
    [[0, 0, null, null]]);
  assert.deepEqual(run("SELECT key, COUNT(*) FROM shared_fields WHERE key = 'missing' GROUP BY key"), []);
  assert.deepEqual(run('SELECT key FROM shared_fields GROUP BY key ORDER BY key'), [['other'], ['player']]);
  assert.throws(() => run('SELECT path, COUNT(*) FROM shared_fields GROUP BY key'), /字段「path」需要加入 GROUP BY/);
});

test('HAVING filters completed groups after WHERE and before ORDER BY and LIMIT', () => {
  const rows = [['ten', 10], ['eleven', 11], ['twelve', 12]].flatMap(([key, count]) =>
    Array.from({ length: count }, (_, i) => ({ key, label: key, path: String(i), value: i, type: 'number' })));
  const run = query => compileFieldSql(query).run(rows, fields => fields);
  assert.deepEqual(run('SELECT key, COUNT(*) AS n FROM shared_fields GROUP BY key HAVING COUNT(*) > 10 ORDER BY n'),
    [['eleven', 11], ['twelve', 12]]);
  assert.deepEqual(run('SELECT key FROM shared_fields WHERE value > 0 GROUP BY key HAVING COUNT(*) > 10 ORDER BY key LIMIT 1'),
    [['twelve']]);
  assert.deepEqual(run("SELECT key FROM shared_fields GROUP BY key HAVING NOT (SUM(value) <= 55 OR key = 'ten')"),
    [['twelve']]);
  assert.deepEqual(run("SELECT COUNT(*) FROM shared_fields WHERE key = 'missing' HAVING COUNT(*) = 0"), [[0]]);
  assert.deepEqual(run("SELECT SUM(value) FROM shared_fields WHERE key = 'missing' HAVING AVG(value) > 0"), []);
  assert.throws(() => run('SELECT key FROM shared_fields GROUP BY key HAVING path = \'0\''), /字段「path」需要加入 GROUP BY/);
  assert.throws(() => run('SELECT COUNT(*) FROM shared_fields WHERE COUNT(*) > 10'), /未知字段/);
});

test('DISTINCT deduplicates projected tuples by value and type before ordering and limiting', () => {
  const row = { key: 'player', label: '状态', path: 'hp' };
  const rows = [
    { ...row, value: 42, type: 'number' },
    { ...row, path: 'maxHp', value: 42, type: 'number' },
    { ...row, value: '42', type: 'string' },
    { ...row, value: null, type: 'null' },
    { ...row, value: null, type: 'null' },
    { ...row, key: 'enemy', value: 42, type: 'number' },
  ];
  const run = query => compileFieldSql(query).run(rows, fields => fields);
  assert.deepEqual(run('SELECT DISTINCT key, value FROM shared_fields ORDER BY key, value'),
    [['enemy', 42], ['player', 42], ['player', '42'], ['player', null]]);
  assert.deepEqual(run('SELECT DISTINCT value FROM shared_fields LIMIT 2'), [[42], ['42']]);
  assert.deepEqual(run('SELECT DISTINCT key AS id FROM shared_fields ORDER BY id'), [['enemy'], ['player']]);
  assert.deepEqual(run('SELECT DISTINCT COUNT(*) FROM shared_fields GROUP BY key, path HAVING COUNT(*) = 1'), [[1]]);
  assert.throws(() => run('SELECT DISTINCT key FROM shared_fields ORDER BY path'), /只能使用已选列/);
});

test('LIKE matches text patterns with SQL wildcards and preserves unknown results under negation', () => {
  const row = { key: 'dungeon.player', label: '玩家', path: 'stats.hp', value: null, type: 'null' };
  const matches = (condition, fields = row) =>
    compileFieldSql(`SELECT key FROM shared_fields WHERE ${condition}`).run([fields], item => item).length === 1;
  assert.equal(matches("key LIKE 'dungeon.%' AND path LIKE '%hp%'"), true);
  assert.equal(matches("key LIKE 'dungeon%' AND path NOT LIKE '%mp%'"), true);
  assert.equal(matches("key LIKE 'dungeon._layer'"), true);
  assert.equal(matches("key LIKE 'dungeon.%'", { ...row, key: 'dungeon.' }), true);
  assert.equal(matches("key LIKE 'dungeon._'", { ...row, key: 'dungeon.🐉' }), true);
  assert.equal(matches("key LIKE 'dungeon.%'", { ...row, key: 'dungeon-player' }), false);
  assert.equal(matches("key LIKE 'Dungeon.%' OR path LIKE 'hp'"), false);
  assert.equal(matches("value NOT LIKE '%'"), false);
  assert.equal(matches("value LIKE '4%'", { ...row, value: 42 }), false);
});

test('IN checks a nonempty list and observes NULL results under negation', () => {
  const row = { key: "player's stats", label: '玩家', path: 'hp', value: 42, type: 'number' };
  const matches = condition =>
    compileFieldSql(`SELECT key FROM shared_fields WHERE ${condition}`).run([row], item => item).length === 1;
  assert.equal(matches("key IN ('enemy', 'player''s stats', NULL) AND value IN (23, 42)"), true);
  assert.equal(matches("key NOT IN ('enemy', 'scene')"), true);
  assert.equal(matches("key NOT IN ('enemy', NULL)"), false);
  assert.equal(matches("value IN ('42') OR NULL IN (42)"), false);
  assert.equal(matches("key IN ('enemy') OR path LIKE 'h%'"), true);
  assert.throws(() => matches('key IN ()'));
  assert.throws(() => matches("key IN ('enemy',)"));
});

test('field rows distinguish cycles from repeated references and signal truncation', () => {
  const shared = { 'a.b': 3 };
  const value = { first: shared, second: shared, tags: new Set(['ready', 'done']) };
  value.self = value;
  assert.deepEqual(collectSharedDataRows(value), [
    { path: 'first["a.b"]', value: '3', scalar: 3 },
    { path: 'second["a.b"]', value: '3', scalar: 3 },
    { path: 'tags[0]', value: 'ready', scalar: 'ready' },
    { path: 'tags[1]', value: 'done', scalar: 'done' },
    { path: 'self', value: '[循环引用]' },
  ]);
  assert.equal(collectSharedDataRows(value, 2).at(-1).path, '…');
});
