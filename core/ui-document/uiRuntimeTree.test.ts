import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { UiRuntimeTree } from './uiRuntimeTree.ts';
import { runtimeView, itemAction } from './uiRuntimeView.ts';
import { resolveUiNodeLayout } from './uiDocument.layout.ts';
import { parseUiDocument } from './uiDocument.ts';

function example(key: string) {
  const name = 'runtime_demo_' + key;
  return parseUiDocument(
    JSON.parse(readFileSync(new URL('../../config/uiPreviewPresets/' + name + '.json', import.meta.url), 'utf8')),
    name,
  );
}
test('two overlays keep isolated data and publish one batch, not editor history', () => {
  const doc = example('nodes'),
    a = new UiRuntimeTree(doc),
    b = new UiRuntimeTree(doc);
  let changes = 0;
  a.subscribe(() => changes++);
  a.batch((tree) => {
    tree.createNode({ id: 'temp', type: 'label', parentId: 'stack', props: { content: 'new' } });
    tree.setProps('temp', { fontSize: 16 });
    tree.setSiblingIndex('temp', 0);
    tree.setVisible('temp', false);
    tree.setLayout('temp', { mode: 'absolute', x: 1, y: 2, width: 240, height: 65, zIndex: 1 });
  });
  assert.equal(changes, 1);
  assert.equal(a.getChildren('stack')[0].id, 'temp');
  assert.equal(a.getNode('temp')?.props.fontSize, 16);
  assert.equal(a.getNode('temp')?.visible, false);
  assert.equal(a.getNode('temp')?.layout.zIndex, 1);
  assert.equal(b.hasNode('temp'), false);
  assert.equal(doc.nodes.temp, undefined);
  a.setParent('temp', null);
  assert.equal(a.getNode('temp')?.parentId, null);
  a.clearChildren('stack');
  assert.equal(a.getChildren('stack').length, 0);
  assert.equal(b.getChildren('stack').length, 3);
});
test('invalid edits roll back and disposal releases owned resources exactly once', () => {
  const tree = new UiRuntimeTree(example('nodes'));
  let removed = 0;
  tree.onRemove('notice-initial-0', () => removed++);
  const snapshot = tree.getSnapshot();
  assert.throws(() =>
    tree.batch((t) => {
      t.removeNode('notice-initial-0');
      t.setParent('stack', 'notice-initial-1');
    }),
  );
  assert.equal(tree.getSnapshot(), snapshot);
  assert.equal(removed, 0);
  assert.throws(() => tree.createNode({ id: 'stack', type: 'label' }));
  assert.throws(() => tree.createNode({ id: '__proto__', type: 'label' }));
  tree.removeNode('stack');
  assert.equal(removed, 1);
  tree.onRemove('heading', () => removed++);
  tree.dispose();
  tree.dispose();
  assert.equal(removed, 2);
  assert.throws(() => tree.update({}));
});
test('clones retarget internal controls and array template ids', () => {
  const doc = example('roster');
  doc.nodes.choose.props.navDown = 'member-name';
  const t = new UiRuntimeTree(doc, doc.previewContext);
  const { ids } = t.cloneSubtree('roster', { id: 'second' });
  const row = t.getChildren('second')[0];
  assert.ok(row);
  assert.equal(t.getNode('second')!.props.listTemplate, ids.get('member'));
  const controls = t.getChildren(row.id);
  assert.equal(controls.at(-1)!.props.navDown, controls[1].id);
  t.cloneNode('roster', { id: 'shallow' });
  assert.equal(t.getChildren('shallow').length, 0);
});
test('array diff keeps stable keys and unchanged nodes, refreshes local data, drops obsolete rows', () => {
  const doc = example('inventory'),
    t = new UiRuntimeTree(doc, doc.previewContext);
  const rows = doc.previewContext!.items as Record<string, unknown>[];
  const before = t.getSnapshot(),
    first = t.getChildren('bag')[0],
    button = first.childIds.at(-1)!;
  let released = false;
  t.onRemove(button, () => (released = true));
  assert.equal(itemAction('use:{$item.id}:{$index}:{$key}', before.items.get(button)), 'use:potion:0:potion');
  t.update({ items: [rows[2], rows[0]] });
  assert.equal(t.getChildren('bag')[1].id, first.id);
  assert.equal(t.getSnapshot().document.nodes[button], before.document.nodes[button]);
  assert.equal(t.getSnapshot().items.get(button)?.index, 1);
  assert.equal(released, false);
  t.update({ items: [{ ...rows[0], count: 9 }] });
  assert.equal(t.getNode(first.childIds[1])!.bindings!.text.fallback, 9);
  t.update({ items: [], empty: true });
  assert.equal(released, true);
  assert.equal(t.getChildren('bag').length, 0);
  assert.equal(t.getNode('bag')!.visible, false);
  assert.equal(t.getNode('empty')!.visible, true);
  assert.equal(doc.nodes.bag.visible, true);
  assert.equal(doc.nodes.empty.visible, false);
});
test('local conditions, global enabled state, nested paths and flow recomputation', () => {
  const doc = example('roster');
  doc.nodes.roster.props.listSource = 'party.members';
  const rows = doc.previewContext!.items as unknown[];
  const tree = new UiRuntimeTree(doc, { party: { members: rows }, ready: false });
  const [a, b] = tree.getChildren('roster');
  assert.equal(tree.getNode(a.childIds[3])!.props.interactable, false);
  assert.equal(tree.getNode(b.childIds[2])!.visible, false);
  assert.equal(tree.getNode(a.childIds[2])!.visible, true);
  const y = resolveUiNodeLayout(tree.getSnapshot().document, a.id)!.layout.y;
  tree.update({ 'party.members': [rows[1]], ready: true });
  assert.equal(resolveUiNodeLayout(tree.getSnapshot().document, b.id)!.layout.y, y);
  assert.equal(tree.getNode(b.childIds[3])!.props.interactable, true);
  tree.setEnabled('roster', false);
  assert.equal(tree.getNode(b.childIds[3])!.props.interactable, false);
});
test('bad array input is isolated, preview quantity never leaks to runtime', () => {
  const doc = example('inventory');
  doc.nodes.bag.props.listPreviewCount = 3;
  const view = runtimeView(doc, { items: [{ id: 'x' }, { id: 'x' }, {}, null, { id: 'y' }] });
  assert.equal(view.warnings.length, 3);
  assert.equal(view.document.nodes.bag.childIds.length, 2);
  assert.equal(runtimeView(doc, {}).document.nodes.bag.childIds.length, 0);
  assert.equal(runtimeView(doc, {}, true).document.nodes.bag.childIds.length, 3);
  assert.equal(runtimeView(doc, { items: [] }, true).document.nodes.bag.childIds.length, 0);
  doc.nodes.bag.props.listTemplate = 'broken';
  const bad = runtimeView(doc, { items: [] });
  assert.equal(bad.warnings.length, 1);
  assert.ok(bad.document.nodes.cell);
});
