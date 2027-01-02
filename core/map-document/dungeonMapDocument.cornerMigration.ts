import { allCorners } from '../dungeon-space/index.ts';
import type { DungeonMapDocumentV2 } from './dungeonMapDocument.types.ts';

/** Only mutate the parser's private clone. Leave invalid or unknown versions for validation. */
export function migrateColliderCorners(document: DungeonMapDocumentV2) {
  const rows = document.components['spatial-collider'];
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (row?.version !== 1 || (row.footprint !== 'center' && row.footprint !== 'full-tile')) continue;
    row.openCorners = allCorners(row.footprint === 'center');
    row.version = 2;
    for (const field of ['footprint', 'shape', 'radius', 'halfWidth', 'halfHeight', 'offsetX', 'offsetY']) delete row[field];
  }
}
