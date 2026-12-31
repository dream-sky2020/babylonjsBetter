import type { ScriptRuntime } from '../../../../core/ui-script/runtime.ts';
import type { UiRuntimeTree, UiItemScope } from '@/core/ui-document';

export function exampleAction(tree: UiRuntimeTree, action: string, scope?: UiItemScope, ui?: ScriptRuntime) {
  const { document: doc } = tree.getSnapshot();
  const values = ui?.context ?? tree.getSnapshot().values;
  if (doc.metadata?.runtime !== 'dynamic-demo' || !action.startsWith('demo:')) return false;
  const command = action.split(':')[1];
  const serial = Number(values.serial ?? 0) + 1;
  if (command === 'spawn') {
    tree.batch((t) => {
      const id = 'notice-' + serial;
      t.createNode({
        id,
        type: 'button',
        parentId: 'stack',
        name: '临时通知 ' + serial,
        layout: { mode: 'absolute', x: 0, y: 0, width: 450, height: 64, zIndex: 0 },
        props: {
          content: '第 ' + serial + ' 条通知     ·     点击移除',
          action: 'demo:remove:' + id,
          fill: '#25455c',
          textColor: '#e2f5ff',
          fontSize: 21,
        },
      });
      if (!ui) t.update({ ...values, serial });
    });
    ui?.update({ ...values, serial });
  } else if (command === 'remove') tree.removeNode(action.slice('demo:remove:'.length));
  else if (command === 'copy') {
    const first = tree.getChildren('stack')[0];
    if (first)
      tree.batch((t) => {
        const id = 'copy-' + serial;
        t.cloneSubtree(first.id, { id });
        t.setProps(id, { content: '副本 ' + serial + '     ·     点击移除', action: 'demo:remove:' + id });
        t.update({ ...values, serial });
      });
  } else if (command === 'clear') tree.clearChildren('stack');
  else {
    const rows = (Array.isArray(values.items) ? values.items : []) as Record<string, unknown>[];
    const names = ['星砂', '月桂', '琥珀', '银叶', '青玉', '石英'];
    const next = { ...values };
    if (command === 'add') {
      next.serial = serial;
      next.items = [
        ...rows,
        {
          id: 'extra-' + serial,
          name: names[(serial - 1) % names.length] + ' ' + serial,
          count: 3,
          enabled: true,
          color: '#25475a',
          selected: false,
        },
      ];
    } else if (command === 'reverse') next.items = rows.slice().reverse();
    else if (command === 'empty') next.items = [];
    else if (command === 'toggle') next.ready = !values.ready;
    else if (command === 'use' && scope) {
      next.items = rows.flatMap((r) =>
        r.id !== scope.key ? [r] : Number(r.count) > 1 ? [{ ...r, count: Number(r.count) - 1 }] : [],
      );
    } else if (command === 'pick' && scope) {
      next.items = rows.map((r) => ({ ...r, selected: r.id === scope.key }));
      next.choice = '当前选择 · ' + String((scope.item as Record<string, unknown>).name);
    } else return false;
    next.empty = Array.isArray(next.items) && !next.items.length;
    if (ui) ui.update(next);
    else tree.update(next);
  }
  return true;
}
