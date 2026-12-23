import { createPortal } from 'react-dom';
import { useState } from 'react';
import {
  getUiLayoutParentRect,
  resolveUiNode,
  setUiNodeWorldRect,
  type UiDocumentStore,
  type UiDocument,
  type UiRect,
  type UiNode,
} from '@/core/ui-document';
import { visualMatrix, selectionStyle } from '@/core/ui-document/uiVisualTransform';
import { managedByParent } from '@/core/ui-document/uiAutoLayout';
import { axes, dimension, end, center, type Guide } from './precision';
export function Guides({ guides, z }: { guides: Guide[]; z: number }) {
  return (
    <>
      {guides.map(({ axis, at, from, to, label }, i) => (
        <div
          key={i}
          className="precision-guide"
          style={
            axis === 'x'
              ? { left: at, top: from, width: 1 / z, height: to - from }
              : { top: at, left: from, height: 1 / z, width: to - from }
          }
        >
          {label && <span style={{ fontSize: 12 / z }}>{label}</span>}
        </div>
      ))}
    </>
  );
}
type Props = { doc: UiDocument; store: UiDocumentStore; node: UiNode; z: number };
// Compensate for transform-origin so a pivot edit keeps the rendered corners fixed.
export function pivotRect(doc: UiDocument, source: UiNode, rect: UiRect, pivot: { x: number; y: number }) {
  if (source.layout.mode !== 'rect-transform') return rect;
  const x = (pivot.x - source.layout.pivot.x) * rect.width,
    y = (pivot.y - source.layout.pivot.y) * rect.height;
  const local = visualMatrix(doc, source.parentId).inverse().multiply(visualMatrix(doc, source.id));
  const delta = local.transformPoint({ x, y, w: 0 });
  return { ...rect, x: rect.x + delta.x - x, y: rect.y + delta.y - y };
}
export function Anchors({ doc, store, node, z }: Props) {
  const [drag, start] = useState<{ key: string; x: number; y: number; source: UiNode; rect: UiRect } | null>(null);
  const r = resolveUiNode(doc, node)!,
    l = node.layout,
    parent = getUiLayoutParentRect(doc, node)!;
  if (l.mode !== 'rect-transform' || r.locked || managedByParent(doc, node)) return null;
  const x = parent.x + parent.width * l.anchorMin.x,
    y = parent.y + parent.height * l.anchorMin.y;
  const w = parent.width * (l.anchorMax.x - l.anchorMin.x),
    h = parent.height * (l.anchorMax.y - l.anchorMin.y);
  const pivot = visualMatrix(doc, node.id).transformPoint({
    x: r.layout.x + l.pivot.x * r.layout.width,
    y: r.layout.y + l.pivot.y * r.layout.height,
  });
  const handle = (key: string, left: number, top: number, tx: number, ty: number) => (
    <button
      key={key}
      type="button"
      className="anchor-dot"
      data-canvas-tool={key}
      title={key === 'pivot' ? '轴心' : key === 'all' ? '移动所有锚点' : '拖动锚点 ' + key}
      style={{
        left,
        top,
        transform: 'translate(' + tx + '%,' + ty + '%) scale(' + 1 / z + ')',
        transformOrigin: -tx + '% ' + -ty + '%',
      }}
      onPointerDown={(e) => {
        if (store.inTransaction) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start({ key, x: e.clientX, y: e.clientY, source: node, rect: r.layout });
        store.beginTransaction('拖动锚点 / 轴心');
      }}
      onPointerMove={(e) => {
        if (!drag || !store.inTransaction || drag.source.layout.mode !== 'rect-transform') return;
        const original = drag.source.layout;
        const delta = visualMatrix(doc, key === 'pivot' ? node.id : node.parentId)
          .inverse()
          .transformPoint({ x: (e.clientX - drag.x) / z, y: (e.clientY - drag.y) / z, w: 0 });
        store.updateNode(node.id, '调整锚点', (n) => {
          const layout = n.layout;
          if (layout.mode !== 'rect-transform') return;
          for (const a of axes) {
            const d = dimension(a),
              v = delta[a] / (key === 'pivot' ? drag.rect[d] : parent[d]);
            const snap = (t: number) => {
              const values = [0, 0.25, 0.5, 0.75, 1];
              for (const other of Object.values(doc.nodes))
                if (
                  other.id !== n.id &&
                  other.parentId === n.parentId &&
                  other.layout.mode === 'rect-transform' &&
                  key !== 'pivot'
                )
                  values.push(other.layout.anchorMin[a], other.layout.anchorMax[a]);
              const nearest = values.reduce((b, c) => (Math.abs(c - t) < Math.abs(b - t) ? c : b));
              return Math.max(
                0,
                Math.min(
                  1,
                  !e.shiftKey && Math.abs(t - nearest) * (key === 'pivot' ? drag.rect[d] : parent[d]) * z < 6
                    ? nearest
                    : t,
                ),
              );
            };
            if (key === 'pivot') layout.pivot[a] = snap(original.pivot[a] + v);
            else if (key === 'all') {
              const size = original.anchorMax[a] - original.anchorMin[a];
              layout.anchorMin[a] = Math.min(1 - size, snap(original.anchorMin[a] + v));
              layout.anchorMax[a] = layout.anchorMin[a] + size;
            } else if (key.includes(a === 'x' ? 'w' : 'n'))
              layout.anchorMin[a] = Math.min(original.anchorMax[a], snap(original.anchorMin[a] + v));
            else layout.anchorMax[a] = Math.max(original.anchorMin[a], snap(original.anchorMax[a] + v));
          }
          setUiNodeWorldRect(doc, n, pivotRect(doc, drag.source, drag.rect, layout.pivot));
        });
      }}
      onPointerUp={() => {
        start(null);
        store.commitTransaction();
      }}
      onLostPointerCapture={() => {
        if (drag && store.inTransaction) store.rollbackTransaction();
        start(null);
      }}
    >
      {key === 'pivot' ? '⊕' : key === 'all' ? '✥' : '◆'}
    </button>
  );
  return (
    <>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          ...selectionStyle(doc, node.parentId!, { x: 0, y: 0, width: 0, height: 0 }),
        }}
      >
        <div
          style={{ position: 'absolute', left: x, top: y, width: w, height: h, outline: 1 / z + 'px dashed #46e6bb' }}
        />
        {handle('nw', x, y, -100, -100)}
        {handle('ne', x + w, y, 0, -100)}
        {handle('sw', x, y + h, -100, 0)}
        {handle('se', x + w, y + h, 0, 0)}
        {handle('all', x + w / 2, y - 23 / z, -50, -100)}
        {drag && (
          <span className="anchor-info" style={{ left: x, top: y - 62 / z, fontSize: 12 / z }}>
            {[l.anchorMin, l.anchorMax, l.pivot]
              .map((q) => Math.round(q.x * 100) + '%, ' + Math.round(q.y * 100) + '%')
              .join(' / ')}
          </span>
        )}
      </div>
      {handle('pivot', pivot.x, pivot.y, -50, -50)}
    </>
  );
}
export function Measure({ doc, node, z, store, target, done }: Props & { target: string; done(): void }) {
  const [edit, open] = useState<{ value: number; apply(v: number): void }>();
  const source = resolveUiNode(doc, node)!,
    r = source.layout;
  const sibling =
    target && target !== node.id && doc.nodes[target]?.parentId === node.parentId
      ? resolveUiNode(doc, target)
      : undefined;
  const b =
    sibling?.layout ?? (target === 'canvas' ? { x: 0, y: 0, ...doc.canvas } : getUiLayoutParentRect(doc, node)!);
  const disabled = source.locked || managedByParent(doc, node);
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        ...selectionStyle(doc, node.parentId!, { x: 0, y: 0, width: 0, height: 0 }),
      }}
    >
      {edit &&
        createPortal(
          <dialog
            data-canvas-tool="gap"
            className="ui-tools-dialog"
            ref={(el) => {
              if (el && !el.open) el.showModal();
            }}
            onClose={() => {
              open(undefined);
              done();
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = Number(new FormData(e.currentTarget).get('gap'));
                if (Number.isFinite(v)) edit.apply(v);
                open(undefined);
                done();
              }}
            >
              <label>
                间距（负数表示重叠）{' '}
                <input autoFocus type="number" required name="gap" defaultValue={Math.round(edit.value)} />
              </label>
              <button type="submit">应用间距</button>
              <button
                type="button"
                onClick={() => {
                  open(undefined);
                  done();
                }}
              >
                取消
              </button>
            </form>
          </dialog>,
          window.document.body,
        )}
      {axes.flatMap((a) => {
        const cross = a === 'x' ? 'y' : 'x',
          pos = center(r, cross);
        const centerDistance = sibling ? Math.round(Math.abs(center(b, a) - center(r, a))) : 0;
        const segments = sibling
          ? [[center(b, a) < center(r, a) ? end(b, a) : b[a], center(b, a) < center(r, a) ? r[a] : end(r, a)]]
          : [
              [b[a], r[a]],
              [end(b, a), end(r, a)],
            ];
        return segments.map(([from, to], i) => {
          const sign = sibling ? (center(b, a) < center(r, a) ? 1 : -1) : i ? -1 : 1;
          const value = (to - from) * sign;
          return (
            <div
              key={a + i}
              className="precision-guide measure"
              style={
                a === 'x'
                  ? { left: Math.min(from, to), top: pos, width: Math.abs(to - from), height: 1 / z }
                  : { left: pos, top: Math.min(from, to), height: Math.abs(to - from), width: 1 / z }
              }
            >
              <button
                type="button"
                data-canvas-tool="measure"
                disabled={disabled}
                style={{ transform: 'translate(-50%,-50%) scale(' + 1 / z + ')' }}
                title={
                  (sibling?.name ?? (target === 'canvas' ? '画布' : '父级')) +
                  (sibling ? ' · 中心距 ' + centerDistance + 'px' : '') +
                  ' · 点击修改间距，负数表示重叠'
                }
                onClick={() => {
                  open({
                    value,
                    apply: (v) =>
                      store.mutate('修改测量间距', (d) =>
                        setUiNodeWorldRect(d, d.nodes[node.id], { ...r, [a]: from + sign * v - (to - r[a]) }),
                      ),
                  });
                }}
              >
                {Math.round(value)}
              </button>
            </div>
          );
        });
      })}
    </div>
  );
}
