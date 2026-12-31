import assert from 'node:assert/strict';
import test from 'node:test';
import { UiRuntimeTree } from '../ui-document/uiRuntimeTree.ts';
import { ScriptRuntime } from './runtime.ts';
import { UIScript, UIRefMap, UIRefList } from './index.ts';
import doc from '../../config/uiPreviewPresets/runtime_demo_inventory.json' with { type: 'json' };

class Slot extends UIScript {
  constructor() {
    super();
    for (const [kind, name] of Object.entries({
      state: 'count',
      property: 'color',
      input: 'entry',
      node: 'label',
      script: 'peer',
      action: 'click',
      expose: 'read',
    }))
      this.members.push({ kind, name });
    this.members.push({ kind: 'node', name: 'outside' }, { kind: 'input', name: 'index' });
  }
  count = 0;
  color = { r: 1 };
  log = [];
  onMount() {
    this.log.push('mount');
    this.repeat(0.1, () => this.count++);
  }
  onReady() {
    this.log.push('ready');
  }
  onShow() {
    this.log.push('show');
  }
  onHide() {
    this.log.push('hide');
  }
  onDestroy() {
    this.log.push('destroy');
  }
  localBindings() {
    return { title: this.entry?.name ?? 'slot' };
  }
  read() {
    return this.count;
  }
  click() {
    this.count++;
  }
}
class Peer extends UIScript {}
const entries = [
  {
    type: Slot,
    mount: { id: 'slot', node: 'cell', references: { label: 'item-name', peer: 'peer', outside: 'heading' } },
  },
  { type: Peer, mount: { id: 'peer', node: 'unit' } },
];
function setup(list = false) {
  const base = structuredClone(doc);
  if (!list) delete base.nodes.bag.props.listSource;
  base.nodes['item-name'].bindings.text = { source: 'slot.title' };
  base.nodes.use.props.action = 'slot.click';
  base.nodes.use.props.navLeft = 'item-name';
  const tree = new UiRuntimeTree(base, doc.previewContext);
  const rt = new ScriptRuntime(tree);
  rt.mount(entries);
  return rt;
}

test('copy, copy of copy, bindings, controls, references and independent lifecycle', () => {
  const rt = setup();
  const original = rt.getScript(Slot);
  original.count = 50;
  original.color.r = 23;
  const obj = { name: 'A' };
  const a = rt.instantiate(rt.requireNode('cell'), {
    inputs: { entry: obj },
    name: 'copy',
    visible: false,
    position: { x: 16, y: 9 },
  });
  const b = rt.instantiate(a.root, { inputs: { entry: { name: 'B' } }, visible: true });
  const s = a.getScript(Slot),
    other = b.getScript('slot');
  assert.equal(a.root.visible, false);
  assert.equal(b.root.visible, true);
  assert.equal(s.entry, obj);
  assert.notEqual(s.id, other.id);
  assert.equal(other.label.id, b.findNode('item-name').id);
  assert.equal(other.peer, b.getScript('peer'));
  assert.equal(other.outside.id, 'heading');
  assert.equal(other.label.text, 'B');
  assert.equal(other.label.data.bindings.text.source, other.id + '.title');
  assert.equal(b.findNode('use').data.props.navLeft, other.label.id);
  assert.equal(other.color.r, 23);
  assert.notEqual(other.color, s.color);
  assert.deepEqual(s.log, ['mount', 'ready', 'show']);
  assert.equal(a.call('slot.read'), 0);
  rt.action(a.findNode('use').data.props.action);
  assert.equal(s.count, 1);
  assert.equal(other.count, 0);
  const map = new UIRefMap(),
    list = new UIRefList();
  map.set('active', s).set('active', other);
  list.add(s).add(a).add(s.label);
  a.destroy();
  a.destroy();
  assert.equal(map.get('active'), other);
  assert.equal(list.length, 0);
  assert.deepEqual(s.log, ['mount', 'ready', 'show', 'hide', 'destroy']);
  rt.step(0.2);
  assert.equal(s.count, 1);
  assert.equal(other.count, 1);
  rt.remove(other);
  assert.equal(map.size, 0);
  assert.equal(b.getScript('slot'), undefined);
  rt.dispose();
});
test('keyed script rows preserve identity, scope, input and state then release on removal', () => {
  const rt = setup(true),
    bag = rt.requireNode('bag').list;
  assert.equal(rt.scripts.has('slot'), false);
  const original = bag.getByKey('potion'),
    s = original.getScript('slot');
  assert.equal(s.entry.id, 'potion');
  assert.equal(s.index, 0);
  assert.equal(s.label.text, s.entry.name);
  assert.equal(s.label.instance, original);
  assert.equal(rt.tree.getSnapshot().items.get(s.label.id).key, 'potion');
  rt.action(original.findNode('use').data.props.action);
  const focused = [];
  for (const i of bag.instances) i.getScript('slot').onItemFocus = () => focused.push(i.row.key);
  rt.focus(rt.tree.getSnapshot().items.get(s.label.id));
  assert.deepEqual(focused, ['potion']);
  const [a, b] = doc.previewContext.items;
  rt.update({ items: [b, { ...a, name: 'new' }, a] });
  assert.equal(bag.instances[1], original);
  assert.equal(s.index, 1);
  assert.equal(s.count, 1);
  assert.equal(s.label.text, 'new');
  assert.ok(rt.records.some((d) => d.level === '警告'));
  s.label.text = 'explicit';
  assert.equal(s.label.text, 'explicit');
  const events = [];
  bag.onCreated((i) => events.push(i.id));
  assert.equal(events.length, 2);
  rt.update({ items: [] });
  assert.equal(bag.instances.length, 0);
  assert.equal(rt.scripts.size, 0);
  assert.equal(original.isValid, false);
  assert.equal(s.isValid, false);
  assert.equal(rt.tree.getSnapshot().values[s.id + '.count'], undefined);
  rt.update({ items: [a] });
  assert.notEqual(bag.getByKey(a.id).id, original.id);
  assert.equal(events.length, 3);
  rt.dispose();
});
test('failed clones roll back nodes and registrations', () => {
  const rt = setup();
  const original = rt.requireNode('cell');
  const size = rt.scripts.size;
  const before = rt.tree.getChildren('bag').length;
  const prev = Slot.prototype.onMount;
  try {
    Slot.prototype.onMount = () => {
      throw Error('failure');
    };
    assert.throws(() => rt.instantiate(original), /failure/);
  } finally {
    Slot.prototype.onMount = prev;
  }
  assert.equal(rt.scripts.size, size);
  assert.equal(rt.tree.getChildren('bag').length, before);
  rt.dispose();
});
test('copying a live list creates one independent set of rows and preserves input mapping', () => {
  const rt = setup(true);
  const original = rt.requireNode('bag');
  const copy = rt.instantiate(original);
  const rows = copy.root.list;
  assert.equal(rows.instances.length, original.list.instances.length);
  const slot = rows.getByKey('potion').getScript('slot');
  assert.equal(slot.entry.id, 'potion');
  assert.notEqual(slot, original.list.getByKey('potion').getScript('slot'));
  copy.destroy();
  assert.equal(slot.isValid, false);
  assert.equal(original.list.getByKey('potion').isValid, true);
  rt.dispose();
});
