import assert from 'node:assert/strict';
import test from 'node:test';
import { createDialogueEditorNode as createNode } from './dialogueMap.ts';
import { DIALOGUE_NODE_WHITESPACE_DEFAULTS } from './dialogueMap.types.ts';
import { computeDialogueNodeLayout, dialogueLayoutPointToWorld } from './dialogueNodeLayout.ts';
import { drawDialogueCanvasText, fitDialogueCanvasText, getDialogueCanvasFontSize, getDialogueCanvasTextDetail } from '../../labs/standalone/dialogue-map-canvas-lab/dialogueCanvasText.ts';

const createDialogueEditorNode = (id: string, position: { x: number; y: number }) => { const node = createNode(id, position); node.outputs.clear(); node.outputOrder = []; return node; };

test('node rows use one shared discrete grid', () => {
  const node = createDialogueEditorNode('node', { x: 48, y: 72 });
  const secondLine = 'line:node:second'; node.lines.set(secondLine, { id: secondLine, label: '', text: '' }); node.lineOrder.push(secondLine);
  const firstOutput = 'port:node:output:first'; const secondOutput = 'port:node:output:second';
  node.outputs.set(firstOutput, { id: firstOutput, branch: 'choice' }); node.outputs.set(secondOutput, { id: secondOutput, branch: 'next' }); node.outputOrder.push(firstOutput, secondOutput);
  const layout = computeDialogueNodeLayout(node);
  assert.equal(layout.header.height, 2);
  assert.deepEqual([...layout.lineRows.values()].map((row) => [row.rect.y, row.rect.height]), [[3, 2], [5, 2]]);
  assert.deepEqual([...layout.outputRows.values()].map((row) => [row.rect.y, row.rect.height, row.centerY]), [[7, 2, 8], [9, 2, 10]]);
  assert.deepEqual(layout.outputAnchors.get(firstOutput), { x: 10, y: 8 });
  assert.equal(layout.minimumHeightUnits, 11);
  assert.equal(layout.actualHeightUnits, 11);
});

test('actual height is the larger of requested and content minimum', () => {
  const node = createDialogueEditorNode('node', { x: 0, y: 0 });
  node.display.heightUnits = 12;
  assert.equal(computeDialogueNodeLayout(node).actualHeightUnits, 12);
  node.display.heightUnits = 3;
  const layout = computeDialogueNodeLayout(node);
  assert.equal(layout.minimumHeightUnits, 5);
  assert.equal(layout.actualHeightUnits, 5);
});

test('input rail uses integer slots and can raise minimum height', () => {
  const node = createDialogueEditorNode('node', { x: 0, y: 0 });
  for (let index = 1; index <= 5; index += 1) { const id = `port:node:in_${index}`; node.inputs.set(id, { id }); node.inputOrder.push(id); }
  const layout = computeDialogueNodeLayout(node);
  assert.deepEqual([...layout.inputAnchors.values()].map((point) => point.y), [2.5, 3.5, 4.5, 5.5, 6.5, 7.5]);
  assert.equal(layout.minimumHeightUnits, 8);
});

test('layout anchors convert to canvas world coordinates once', () => {
  const node = createDialogueEditorNode('node', { x: 48, y: 72 }); const inputId = node.inputOrder[0]; const anchor = computeDialogueNodeLayout(node).inputAnchors.get(inputId)!;
  assert.deepEqual(dialogueLayoutPointToWorld(node, anchor), { x: 48, y: 132 });
});

const measure = (text: string) => [...text].length * 10;
test('measured dialogue rows grow on the grid and move the following output anchors', () => {
  const node = createDialogueEditorNode('long', { x: 0, y: 0 });
  node.lines.get(node.lineOrder[0])!.text = '长对白需要自动换行而不能溢出边框。'.repeat(8);
  node.outputs.set('next', { id: 'next', branch: 'choice', label: '继续' }); node.outputOrder.push('next');
  const layout = computeDialogueNodeLayout(node, undefined, measure);
  const line = layout.lineRows.get(node.lineOrder[0])!, output = layout.outputRows.get('next')!;
  assert.equal(line.textBlocks?.find(block => block.role === 'body')?.lines.length, 3);
  assert.equal(line.textBlocks?.find(block => block.role === 'body')?.truncated, true);
  assert.equal(line.rect.height, 4);
  assert.ok(output.rect.y >= line.rect.y + line.rect.height);
  assert.equal(layout.outputAnchors.get('next')?.y, output.centerY);
  assert.equal(layout.actualHeightUnits, layout.minimumHeightUnits);
});

test('measured layout respects hidden line label and preview text and grows narrower rows', () => {
  const node = createDialogueEditorNode('node', { x: 0, y: 0 });
  node.lines.get(node.lineOrder[0])!.text = '这是一段根据节点实际宽度排版的对白。';
  node.display.widthUnits = 14;
  const wide = computeDialogueNodeLayout(node, undefined, measure);
  node.display.widthUnits = 4;
  const narrow = computeDialogueNodeLayout(node, undefined, measure);
  assert.ok(narrow.minimumHeightUnits > wide.minimumHeightUnits);
  node.display.showSpeakerList = false;
  const noLineLabel = computeDialogueNodeLayout(node, undefined, measure);
  assert.ok(noLineLabel.lineRows.get(node.lineOrder[0])!.textBlocks!.every(block => block.role !== 'line-label'));
  node.display.showPreviewText = false;
  assert.deepEqual(computeDialogueNodeLayout(node, undefined, measure).lineRows.get(node.lineOrder[0])!.textBlocks, []);
});

test('output labels stay within measured rows and collapsed slots stay discrete', () => {
  const node = createDialogueEditorNode('node', { x: 0, y: 0 }); node.display.widthUnits = 4;
  node.outputs.set('event', { id: 'event', label: '很长的输出标签'.repeat(8), branch: 'next' }); node.outputOrder.push('event');
  const output = computeDialogueNodeLayout(node, undefined, measure).outputRows.get('event')!;
  assert.equal(output.textBlocks![0].lines.length, 1);
  assert.equal(output.textBlocks!.length, 1);
  assert.ok(output.textBlocks!.every(block => block.lines.every(line => measure(line) <= output.rect.width * 24)));
  node.display.collapsed = true;
  const collapsed = computeDialogueNodeLayout(node, undefined, measure);
  assert.equal(collapsed.outputRows.get('event')!.rect.height, 1);
  assert.equal(collapsed.outputAnchors.get('event')!.y, 2.5);
});

test('text drawing clips to its own box and restores state without compressing glyphs', () => {
  const calls: unknown[][] = [];
  const context = Object.fromEntries(['save', 'beginPath', 'rect', 'clip', 'fillText', 'restore'].map(name => [name, (...args: unknown[]) => calls.push([name, ...args])])) as unknown as CanvasRenderingContext2D;
  context.getTransform = () => ({ a: 1 }) as DOMMatrix;
  context.measureText = text => ({ width: [...text].length * 10, actualBoundingBoxLeft: 1, actualBoundingBoxRight: [...text].length * 10 - 1, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 3 }) as TextMetrics;
  drawDialogueCanvasText(context, { lines: ['第一行', '第二行…'], truncated: true }, { x: 20, y: 40, width: 80, height: 28, scale: 1, color: '#fff' });
  assert.deepEqual(calls[2], ['rect', 20, 40, 80, 28]);
  assert.ok(calls.findIndex(call => call[0] === 'clip') < calls.findIndex(call => call[0] === 'fillText'));
  const painted = calls.filter(call => call[0] === 'fillText');
  assert.deepEqual(painted.map(call => call[1]), ['第一行', '第二行…']);
  assert.equal(context.textBaseline, 'alphabetic');
  painted.forEach(call => {
    const metrics = context.measureText(call[1] as string), x = call[2] as number, y = call[3] as number;
    assert.ok(x - metrics.actualBoundingBoxLeft >= 20);
    assert.ok(x + metrics.actualBoundingBoxRight <= 100);
    assert.ok(y - metrics.actualBoundingBoxAscent >= 40);
    assert.ok(y + metrics.actualBoundingBoxDescent <= 68);
    assert.ok(Number.isInteger(x) && Number.isInteger(y));
  });
  assert.equal(calls.at(-1)![0], 'restore');
});

test('when a compact box overflows vertically it draws the fitting prefix with an ellipsis', () => {
  for (const ratio of [1, 1.25, 2]) {
    const painted: string[] = [];
    const context = Object.fromEntries(['save', 'beginPath', 'rect', 'clip', 'restore'].map(name => [name, () => {}])) as unknown as CanvasRenderingContext2D;
    context.measureText = text => ({ width: text.length * 8, actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: text.length * 8, actualBoundingBoxAscent: 9, actualBoundingBoxDescent: 3 }) as TextMetrics;
    context.fillText = (text, _x, y) => {
      assert.ok(y - 9 >= 0 && y + 3 <= 30);
      painted.push(text);
    };
    const box = { x: 0, y: 0, width: 120, height: 30, scale: .3, pixelRatio: ratio, color: '#fff' };
    const text = '第一行\n第二行\n第三行';
    const fitted = fitDialogueCanvasText(text, { ...box, maxLines: 12 }, value => context.measureText(value).width);
    assert.equal(fitted.lines.length, 3);
    drawDialogueCanvasText(context, fitted, box);
    assert.deepEqual(painted, ['第一行', '第二行…']);
  }
});

test('readability modes and font sizes remain bounded at fractional zoom and DPR', () => {
  for (const ratio of [1, 1.25, 2]) for (const scale of [.45, .75, .9, .97, 1, 1.25]) {
    const size = getDialogueCanvasFontSize(12, scale, ratio);
    assert.ok(size >= 10);
    assert.ok(Math.abs(size * ratio - Math.round(size * ratio)) < 1e-8);
  }
  assert.equal(getDialogueCanvasTextDetail(.3), 'compact');
  assert.equal(getDialogueCanvasTextDetail(.65), 'content');
  assert.equal(getDialogueCanvasTextDetail(.9), 'full');
});

test('zoom gives whitespace to text rows without changing the card bounds', () => {
  const node = createNode('action', { x: 0, y: 0 }, 'action');
  assert.ok(node.kind === 'action');
  node.action = { type: 'shared-variable', variableId: '脚踏板次数', variableOperation: 'add', value: 1 };
  node.display.heightUnits = 24;
  const full = computeDialogueNodeLayout(node, undefined, measure);
  const content = computeDialogueNodeLayout(node, undefined, measure, 'content');
  const compact = computeDialogueNodeLayout(node, undefined, measure, 'compact');
  const row = compact.lineRows.get('summary:action')!;
  assert.equal(content.actualHeightUnits, full.actualHeightUnits);
  assert.equal(compact.actualHeightUnits, full.actualHeightUnits);
  assert.equal(row.rect.y, full.header.height);
  assert.deepEqual(compact.whitespaceRegions, []);
  const port = node.outputOrder[0];
  const output = compact.outputRows.get(port)!;
  assert.equal(row.rect.y + row.rect.height, output.rect.y);
  assert.equal(output.rect.y + output.rect.height, full.actualHeightUnits);
  assert.equal(compact.outputAnchors.get(port)?.y, output.centerY);
  assert.equal(node.display.heightUnits, 24);

  const text = '一段需要换行的较长文字。'.repeat(5);
  const boxFor = (height: number) => ({ width: 90, height: height * 24 * .45, scale: .45, pixelRatio: 1, maxLines: Infinity });
  const standardRow = full.lineRows.get('summary:action')!;
  const before = fitDialogueCanvasText(text, boxFor(standardRow.rect.height), measure);
  const after = fitDialogueCanvasText(text, boxFor(row.rect.height), measure);
  assert.ok(before.truncated);
  assert.ok(after.lines.length > before.lines.length);
  assert.equal(after.truncated, false);
});

test('text is abbreviated only when its row cannot fit it in full', () => {
  const box = { width: 90, height: 16, scale: .45, pixelRatio: 1, maxLines: 2 };
  assert.deepEqual(fitDialogueCanvasText('继续', box, measure).lines, ['继续']);
  assert.deepEqual(fitDialogueCanvasText('继续', { ...box, height: 2 }, measure).lines, []);
  assert.equal(fitDialogueCanvasText('一段需要换行的较长对白', box, measure).lines[0].endsWith('…'), true);
  assert.equal(fitDialogueCanvasText('一段需要换行的较长对白', { ...box, height: 27 }, measure).lines.length, 2);
});

test('condition and event cards expose their own measured summaries without saved dialogue lines', () => {
  for (const kind of ['condition', 'event'] as const) {
    const node = createNode('rule', { x: 0, y: 0 }, kind); const layout = computeDialogueNodeLayout(node, undefined, measure);
    assert.equal(node.lines.size, 0); assert.ok(layout.lineRows.has('summary:rule'));
    assert.ok(layout.lineRows.get('summary:rule')!.textBlocks!.some(block => block.role === 'body'));
  }
});

test('flat conditions each get a visible measured row and move branch anchors below them', () => {
  const node = createNode('visible', { x: 0, y: 0 }, 'condition'); if (node.kind !== 'condition') return;
  const comparison = { type: 'compare' as const, operator: 'gte' as const, left: { type: 'memory' as const, key: 'player', path: ['level'] }, right: { type: 'literal' as const, value: 10 } };
  for (const type of ['all', 'any'] as const) {
    node.condition = { type, conditions: [comparison, { ...comparison, operator: 'lt', right: { type: 'literal', value: 20 } }] };
    const layout = computeDialogueNodeLayout(node, undefined, measure);
    assert.equal(layout.lineRows.size, 3);
    assert.equal(layout.lineRows.get('summary:visible')!.textBlocks!.find(block => block.role === 'body')!.lines.join(''), type === 'all' ? '全部满足' : '任一满足');
    for (let index = 0; index < 2; index++) {
      const row = layout.lineRows.get(`condition:visible:${index}`)!;
      assert.match(row.textBlocks!.find(block => block.role === 'body')!.lines.join(''), /player.level/);
      assert.ok(layout.outputAnchors.get(node.outputOrder[0])!.y > row.rect.y + row.rect.height);
    }
    assert.equal(node.lines.size, 0);
  }
});


test('compact cards fit measured content and keep output anchors inside their rows', () => {
  const node = createNode('event', { x: 0, y: 0 }, 'event');
  node.display.heightUnits = 40;
  const spacious = computeDialogueNodeLayout(node, undefined, measure);
  node.display.whitespace = Object.fromEntries(Object.keys(DIALOGUE_NODE_WHITESPACE_DEFAULTS).map(key => [key, false]));
  const originalDisplay = structuredClone(node.display);
  const compact = computeDialogueNodeLayout(node, undefined, measure);
  assert.ok(compact.actualHeightUnits < spacious.minimumHeightUnits);
  assert.equal(compact.actualHeightUnits, compact.minimumHeightUnits);
  assert.equal(compact.header.height, 1);
  for (const row of [...compact.lineRows.values(), ...compact.outputRows.values()]) {
    for (const block of row.textBlocks ?? []) {
      assert.ok(block.offsetY + block.lines.length * 18 <= row.rect.height * 24);
    }
    assert.ok(row.rect.y + row.rect.height <= compact.actualHeightUnits);
  }
  for (const [id, anchor] of compact.outputAnchors) assert.equal(anchor.y, compact.outputRows.get(id)?.centerY);
  assert.deepEqual(node.display, originalDisplay);
  node.display.whitespace = { ...DIALOGUE_NODE_WHITESPACE_DEFAULTS };
  assert.equal(computeDialogueNodeLayout(node, undefined, measure).actualHeightUnits, 40);
});


test('title spacing can remain spacious while each other node region is compact', () => {
  const node = createNode('mixed', { x: 48, y: 72 }, 'event');
  node.display.heightUnits = 40;
  node.display.whitespace = Object.fromEntries(Object.keys(DIALOGUE_NODE_WHITESPACE_DEFAULTS).map(key => [key, false]));
  const compact = computeDialogueNodeLayout(node, undefined, measure);
  node.display.whitespace.header = true;
  const mixed = computeDialogueNodeLayout(node, undefined, measure);
  assert.equal(mixed.header.height, 2);
  assert.equal(mixed.actualHeightUnits, compact.actualHeightUnits + 1);
  assert.equal([...mixed.lineRows.values()][0].rect.y, mixed.header.height);
  for (const [id, anchor] of mixed.outputAnchors) assert.equal(anchor.y, compact.outputAnchors.get(id)!.y + 1);
  const expected = mixed;
  for (const key of ['content', 'outputs', 'top', 'height'] as const) {
    node.display.whitespace[key] = true;
    const layout = computeDialogueNodeLayout(node, undefined, measure);
    assert.ok(layout.actualHeightUnits > expected.actualHeightUnits, key);
    assert.equal(layout.header.height, 2);
    node.display.whitespace[key] = false;
  }
  for (const rect of expected.whitespaceRegions) {
    assert.ok(rect.height > 0 && rect.y >= 0 && rect.y + rect.height <= expected.actualHeightUnits);
  }
});
