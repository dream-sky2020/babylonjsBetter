import type { DungeonMapDocumentV2 } from './dungeonMapDocument.types.ts';

export function upgradeVisualComponent(row: Record<string, unknown>, gridAligned = false) {
  if (row.version !== 1 || !Array.isArray(row.objects)) return row;
  const objects = row.objects.map((old) => {
    if (!old || !['sphere', 'box', 'model', 'point-light'].includes(old.kind)) throw Error('无效的 V1 视觉对象');
    const { name, kind, offset, scale, color, intensity, range, diameter, width, height, depth, ...rest } = old;
    const base = { ...rest, id: name, name };
    if (kind === 'point-light')
      return { ...base, kind: 'light', color, intensity, light: { primitive: 'point', position: offset, range } };
    if (kind === 'model')
      return {
        ...base,
        kind,
        position: offset,
        ...(scale === undefined ? {} : { scaling: [scale, scale, scale] }),
      };
    const geometry =
      kind === 'box' ? { primitive: kind, width, height, depth } : { primitive: kind, diameter, segments: 12 };
    return { ...base, kind: 'geometry', position: offset, geometry, color, material: { mode: 'unlit' } };
  });
  return {
    ...row,
    version: 2,
    display: {
      compensation: gridAligned ? 'grid' : 'position-only',
      followFacing: !gridAligned,
      followStackPriority: true,
    },
    objects,
  };
}

export function migrateVisualObjects(document: DungeonMapDocumentV2) {
  const rows = document.components['visual-objects'];
  if (!Array.isArray(rows) || !rows.some((row) => row?.version === 1)) return;
  const multi = new Set(
    (document.components['spatial-collider'] ?? [])
      .filter((c) => c.enabled !== false && Array.isArray(c.cells) && c.cells.some((p) => p?.x || p?.y))
      .map((c) => c.entityId),
  );
  for (const row of rows)
    if (row?.version === 1) Object.assign(row, upgradeVisualComponent(row, multi.has(row.entityId)));
}
