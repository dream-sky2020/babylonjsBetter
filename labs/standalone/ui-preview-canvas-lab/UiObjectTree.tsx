import { useState } from 'react';
import { ObjectHierarchy, type EditorHierarchyItem, type EditorHierarchyDropIntent } from '@/core/ui/editor-kit';
import { resolveUiNode, type UiDocument } from '@/core/ui-document';
import { isFlow } from '@/core/ui-document/uiAutoLayout';
import { mounts } from '@/core/ui-script';
import type { Session } from './RuntimePanel';

const UiNodeIcon = ({ group }: { group: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {group ? (
      <>
        <path d="M4 6h6l2 2h8v10H4z" />
        <path d="M8 12h8M12 9v6" />
      </>
    ) : (
      <>
        <rect x="4" y="4" width="16" height="16" rx="2" />
        <path d="M8 8h8v8H8z" />
      </>
    )}
  </svg>
);

export function displayIds(doc: UiDocument, ids: string[]) {
  return isFlow(doc.nodes[doc.nodes[ids[0]]?.parentId ?? ''])
    ? ids
    : [...ids].sort((a, b) => doc.nodes[b].layout.zIndex - doc.nodes[a].layout.zIndex);
}

export function UiObjectTree({
  doc,
  live,
  selected,
  select,
  expanded,
  expand,
  scope,
  muted,
  problems,
  label,
  menu,
  rename,
  toggle,
  move,
}: {
  doc: UiDocument;
  live?: Session;
  selected: string[];
  select: (ids: string[], mode?: 'replace' | 'toggle') => void;
  expanded: Set<string>;
  expand: (ids: Set<string>) => void;
  scope?: string | null;
  muted: string[];
  problems: Map<string, string[]>;
  label: (type: string) => string | undefined;
  menu: (x: number, y: number, parent?: string | null) => void;
  rename: (id: string) => void;
  toggle: (id: string, field: 'visible' | 'locked') => void;
  move: (intent: EditorHierarchyDropIntent) => void;
}) {
  const [query, setQuery] = useState('');
  const scripts = new Set(
    (live?.scripts?.instances.mounts() ?? mounts(doc)).filter((m) => m.enabled !== false).map((m) => m.node),
  );
  const items: Record<string, EditorHierarchyItem> = {};
  const keys = new Map<string, string>();
  for (const node of Object.values(doc.nodes)) {
    const { id, parentId } = node;
    const item = live?.view.items.get(id);
    const row = item && item.listId === parentId;
    if (row) keys.set(id, String(item.key));
    const instance = live?.scripts?.instances.forNode(id);
    const dynamic = live && (row || instance?.id === id || (!live.source.nodes[id] && !item && !instance));
    const resolved = resolveUiNode(doc, node);
    const locked = !!resolved?.locked;
    const virtual = live && !live.tree.source.nodes[id];
    const badges: EditorHierarchyItem['badges'] = [];
    if (!node.visible) badges.push('hidden');
    if (node.locked) badges.push('locked');
    if (node.bindings && Object.keys(node.bindings).length) badges.push('bound');
    if (problems.has(id)) badges.push('warning');
    items[id] = {
      id,
      label: (!live && muted.includes(id) ? '〔暂隐〕' : '') + node.name,
      typeLabel: node.type === 'group' ? 'Group' : (label(node.type) ?? '缺失'),
      parentId,
      childIds: displayIds(doc, node.childIds),
      icon: dynamic ? (
        <span className="preview-instance" title="运行时实例">
          ◈
        </span>
      ) : (
        <UiNodeIcon group={node.type === 'group'} />
      ),
      disabled: !resolved?.visible,
      locked,
      draggable: !locked && !item,
      acceptsChildren: !locked && !virtual,
      badges,
      searchText: [id, node.type, node.note, item?.key, item?.sourceId, row ? '#' + item.key : ''].join(' '),
      title: [node.name, id, node.type, node.note, row ? '#' + item.key : '', ...(problems.get(id) ?? [])]
        .filter(Boolean)
        .join('\n'),
    };
  }
  const count = Object.keys(items).length;
  function locate() {
    setQuery('');
    const next = new Set(expanded);
    for (const id of selected) for (let p = doc.nodes[id]?.parentId; p; p = doc.nodes[p]?.parentId) next.add(p);
    expand(next);
    requestAnimationFrame(() =>
      document
        .querySelector('.dialogue-hierarchy .editor-hierarchy-row.selected')
        ?.scrollIntoView({ block: 'nearest' }),
    );
  }
  return (
    <div
      className="ui-tree-menu-area"
      onContextMenu={(e) => {
        e.preventDefault();
        menu(e.clientX, e.clientY);
      }}
    >
      <div className="ui-tree-tools">
        <button
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            menu(r.left, r.bottom, selected.at(-1));
          }}
        >
          添加 UI
        </button>
        <button onClick={locate} disabled={!selected.length}>
          定位所选
        </button>
        <button onClick={() => expand(new Set(Object.keys(items)))}>展开全部</button>
        <button
          onClick={() => {
            setQuery('');
            expand(new Set());
          }}
        >
          折叠全部
        </button>
      </div>
      <ObjectHierarchy
        className="dialogue-hierarchy"
        eyebrow="UI OBJECTS"
        title="对象层级"
        showTypeLabels={false}
        status={(live ? '预览 · ' : '') + count}
        searchValue={query}
        onSearchChange={setQuery}
        autoExpandSelection={!live}
        enableRangeSelection
        items={items}
        rootIds={!live && scope ? [scope] : displayIds(doc, doc.rootIds)}
        selectedIds={selected}
        expandedIds={expanded}
        onExpandedChange={expand}
        onContextMenu={(event, id) => {
          event.preventDefault();
          event.stopPropagation();
          menu(event.clientX, event.clientY, id);
        }}
        onFocus={(id) => {
          if (!items[id].locked && (!live || live.tree.source.nodes[id])) rename(id);
        }}
        searchPlaceholder="搜索名称、ID、类型或备注"
        onSelectionChange={(ids, mode) => select(ids, mode === 'toggle' ? 'toggle' : 'replace')}
        onMove={move}
        onClearSelection={() => select([])}
        renderRowMetadata={(id) => {
          const node = doc.nodes[id],
            locked = items[id].locked,
            key = keys.get(id);
          const virtual = !!live && !live.tree.source.nodes[id];
          return (
            <>
              {problems.has(id) && (
                <b style={{ color: '#ffba68' }} title={problems.get(id)?.join('\n')}>
                  ⚠
                </b>
              )}
              {node.note && <span title={node.note}>✎</span>}
              {scripts.has(id) && (
                <span className="node-script" title="已挂载脚本">
                  TS
                </span>
              )}
              {key !== undefined ? (
                <small className="preview-key" title={'#' + key}>
                  <bdi>#{key}</bdi>
                </small>
              ) : (
                <small title={node.type}>{label(node.type) ?? node.type}</small>
              )}
              <button
                disabled={virtual}
                className="ui-row-action"
                title={node.visible ? '隐藏对象' : '显示对象'}
                aria-label={node.name + '：' + (node.visible ? '隐藏' : '显示')}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(id, 'visible');
                }}
              >
                {node.visible ? '◉' : '○'}
              </button>
              <button
                disabled={virtual}
                className="ui-row-action"
                title={locked && !node.locked ? '继承父级锁定' : node.locked ? '解锁对象' : '锁定对象'}
                aria-label={node.name + '：锁定'}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(id, 'locked');
                }}
              >
                {locked ? '◆' : '◇'}
              </button>
            </>
          );
        }}
        footer={
          <>
            <span>{count} 个对象</span>
            <span>{live ? '仅本次预览生效' : 'Shift＋↑↓ 连选 · Ctrl 多选'}</span>
          </>
        }
      />
    </div>
  );
}
