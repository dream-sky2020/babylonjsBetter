import { resolveUiNode, type UiDocument, type UiResolvedNode } from '@/core/ui-document';
import { managedByParent } from '@/core/ui-document/uiAutoLayout';
import { selectionStyle } from '@/core/ui-document/uiVisualTransform';
import type { UiRect } from '@/core/ui-document/uiDocument.layout';
export function CanvasOverlay({
  document,
  selectedIds,
  viewport,
  safe,
  box,
}: {
  document: UiDocument;
  selectedIds: string[];
  viewport: { zoom: number };
  safe: UiRect;
  box: UiRect | null;
}) {
  const primaryId = selectedIds.at(-1);
  return (
    <div className="ui-edit-overlay" aria-hidden="true">
      <div
        className="ui-edit-safe-area"
        style={{ left: safe.x, top: safe.y, width: safe.width, height: safe.height }}
      />
      {selectedIds
        .map((id) => resolveUiNode(document, id))
        .filter((node): node is UiResolvedNode => Boolean(node?.visible))
        .map((node) => (
          <div
            key={node.id}
            data-ui-selection={node.id}
            className={`ui-edit-selection${node.id === primaryId ? ' primary' : ''}`}
            style={{
              ...selectionStyle(document, node.id, node.layout),
              left: node.layout.x,
              top: node.layout.y,
              width: node.layout.width,
              height: node.layout.height,
              borderWidth: 1 / viewport.zoom,
            }}
          >
            {selectedIds.length === 1 &&
              !node.locked &&
              !managedByParent(document, node) &&
              (['nw', 'ne', 'sw', 'se'] as const).map((handle) => (
                <div
                  key={handle}
                  data-ui-resize={node.id}
                  data-handle={handle}
                  className={`ui-edit-handle ${handle}`}
                  style={{ width: 8 / viewport.zoom, height: 8 / viewport.zoom }}
                />
              ))}
          </div>
        ))}
      {box && <div className="ui-edit-box" style={{ left: box.x, top: box.y, width: box.width, height: box.height }} />}
    </div>
  );
}
