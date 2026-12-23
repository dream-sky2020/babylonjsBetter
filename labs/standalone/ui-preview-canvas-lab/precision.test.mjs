import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUiDocument } from '../../../core/ui-document/uiDocument.ts';
import { UiDocumentStore } from '../../../core/ui-document/uiDocument.store.ts';
import { resolveUiNodeLayout } from '../../../core/ui-document/uiDocument.layout.ts';
import { arrange, magnet, reorder } from './precision.ts';
import { convertFlow } from './conversion.ts';
function scene(flow = 'free') {
  const ids = ['a', 'b', 'c'];
  const doc = parseUiDocument({
    schemaVersion: 2,
    presetKey: 'test',
    rootIds: ['g'],
    nodes: {
      g: { type: 'group', childIds: ids, layout: { width: 300, height: 140 }, props: { flow, gapX: 10, gapY: 5 } },
      ...Object.fromEntries(
        ids.map((id, i) => [
          id,
          { type: 'image', parentId: 'g', layout: { x: [8, 100, 210][i], y: 10, width: [40, 80, 60][i], height: 30 } },
        ]),
      ),
    },
  });
  return { doc, ids, r: (id) => resolveUiNodeLayout(doc, id).layout, p: doc.nodes.g };
}
test('equal gaps account for different widths, key alignment keeps reference', () => {
  const { doc, ids, r } = scene();
  arrange(doc, ids, 'gapX');
  assert.equal(r('b').x, 89);
  arrange(doc, ids, 'right', 'key', 0, 1, 'a');
  assert.equal(r('b').x, -32);
  arrange(doc, ids, 'fixedY', 'selection', 16);
  assert.equal(r('b').y, 56);
});
test('edge, repeat gap and resize magnets use independent thresholds', () => {
  const a = { x: 0, y: 0, width: 40, height: 30 },
    b = { ...a, x: 50 };
  assert.equal(magnet({ ...a, x: 103 }, [a, b], 4).delta.x, -3);
  assert.equal(magnet({ ...a, x: 103 }, [a, b], 2).delta.x, 0);
  assert.equal(magnet({ ...a, x: 52 }, [b], 3, '', ['edge']).delta.x, -2);
  assert.equal(magnet({ ...a, width: 37 }, [b], 4, 'se', ['size']).delta.x, 3);
});
test('grow and shrink redistribute after clamping, margins and cross alignment', () => {
  const { doc, r, p } = scene('horizontal');
  Object.assign(doc.nodes.a.props, { growX: 1, maxWidth: 50, marginTop: 5 });
  Object.assign(doc.nodes.b.props, { growX: 1, alignSelf: 'end' });
  assert.equal(r('a').width, 50);
  assert.equal(r('b').width, 170);
  assert.equal(r('a').y, 5);
  assert.equal(r('b').y, 110);
  p.layout.width = 170;
  doc.nodes.b.props.shrinkX = 1;
  assert.equal(r('b').width, 50);
});
test('wrap and reversed drop maintain logical order', () => {
  const { doc, p, r } = scene('horizontal');
  p.layout.width = 130;
  p.props.wrap = true;
  assert.equal(r('c').y, 35);
  p.props.reverse = true;
  reorder(doc, doc.nodes.a, 'c', false);
  assert.deepEqual(p.childIds, ['b', 'c', 'a']);
  assert.equal(r('a').x, 0);
});
test('grid spans reserve subsequent rows and auto columns follow available width', () => {
  const { doc, p, r } = scene('grid');
  Object.assign(p.props, { cellWidth: 80, cellHeight: 40, autoColumns: true });
  Object.assign(doc.nodes.a.props, { colSpan: 2, rowSpan: 2 });
  assert.equal(r('a').width, 170);
  assert.equal(r('b').x, 180);
  assert.equal(r('c').x, 180);
  assert.equal(r('c').y, 45);
});
test('freezing auto layout preserves boxes after inferred ordering', () => {
  const { doc, p, r, ids } = scene();
  p.childIds.reverse();
  convertFlow(doc, p, 'auto');
  assert.equal(p.props.flow, 'horizontal');
  assert.deepEqual(p.childIds, ids);
  const before = ids.map(r);
  convertFlow(doc, p, 'free');
  assert.deepEqual(ids.map(r), before);
});
test('history jumps, labels, saves and checkpoints', () => {
  const { doc } = scene();
  const s = new UiDocumentStore(doc);
  s.beginTransaction('drag');
  for (let i = 0; i < 4; i++) s.updateNode('a', 'step', (n) => (n.layout.x = i));
  s.commitTransaction();
  s.pin('position');
  s.markSaved();
  assert.equal(s.timeline.length, 2);
  assert.equal(s.timeline[1].label, 'drag');
  assert.deepEqual(s.timeline[1].ids, ['a']);
  s.goTo(0);
  assert.equal(s.getDocument().nodes.a.layout.x, 8);
  s.goTo(4);
  assert.equal(s.dirty, false);
  s.restore('position');
  s.restore();
  assert.equal(s.getDocument().nodes.a.layout.x, 3);
});
test('cross-document moves undo together and cannot skip independent edits', () => {
  const { doc } = scene();
  const a = new UiDocumentStore(doc),
    b = new UiDocumentStore(doc);
  a.mutate('out', (d) => (d.name = 'out'));
  b.mutate('in', (d) => (d.name = 'in'));
  a.linkMove(b);
  b.mutate('after', (d) => (d.name = 'after'));
  assert.equal(a.undo(), false);
  b.undo();
  a.undo();
  assert.equal(b.canUndo, false);
  b.redo();
  assert.equal(a.getDocument().name, 'out');
  a.undo();
  b.mutate('branch', (d) => (d.name = 'branch'));
  assert.equal(a.redo(), false);
});

test('conversion infers center alignment for different item heights', () => {
  const { doc, p } = scene();
  doc.nodes.b.layout.height = 40;
  doc.nodes.b.layout.y = 5;
  convertFlow(doc, p, 'auto');
  assert.equal(p.props.alignY, 'center');
});
test('even and between distribute free space without altering authored rectangles', () => {
  const { doc, p, r } = scene('horizontal');
  p.props.justify = 'between';
  assert.equal(r('b').x, 100);
  assert.equal(r('c').x, 240);
  p.props.justify = 'evenly';
  assert.equal(r('a').x, 25);
  assert.equal(doc.nodes.a.layout.x, 8);
});
