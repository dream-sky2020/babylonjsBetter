import { exteriorCorners, offsetTile, ORIGIN, type CellOffset } from '../../../core/dungeon-space/dungeonCells.ts';
import { cornerOutline } from '../../../core/dungeon-space/dungeonCorners.ts';
import { shouldCollidersCollide } from '../../../core/dungeon-spatial/dungeonCollisionFilter.ts';
import type { ISpatialColliderComponent } from '../../../core/entity/components/spatial-collider.component.ts';
import type {
  DungeonMapDocumentV2,
  DungeonMapSpatialAttachmentComponent,
} from '../../../core/map-document/dungeonMapDocument.types.ts';
import { regularGrid } from '../../../core/map-document/dungeonMapDocument.regular.ts';

type Collider = ISpatialColliderComponent & { entityId: string };
export function mapCells(doc?: DungeonMapDocumentV2, includeSingles = false) {
  if (!doc) return;
  const rows = (doc.components['spatial-collider'] ?? []) as unknown as Collider[];
  const large = new Set(rows.filter((c) => c.cells?.some((p) => p.x || p.y)).map((c) => c.entityId));
  if (!large.size && !includeSingles) return;
  const grid = doc.grid;
  const anchors = new Map<string, number>();
  const lookup = regularGrid(grid)?.indexes.tileIndexById;
  for (const entry of doc.components['spatial-attachment'] ?? []) {
    const p = (entry as DungeonMapSpatialAttachmentComponent).targets[0];
    if (p?.kind === 'tile')
      anchors.set(entry.entityId, lookup ? (lookup.get(p.tileId) ?? -1) : grid.tileIds.indexOf(p.tileId));
  }
  const shapes = new Map<string, Collider[]>();
  const occupied = new Map<number, Collider[]>();
  const disabled = new Set(doc.entities.filter((e) => e.enabled === false).map((e) => e.id));
  for (const body of doc.components['spatial-body'] ?? [])
    if (body.enabled === false || body.activeByDefault === false) disabled.add(body.entityId);
  for (const c of rows) {
    const anchor = anchors.get(c.entityId);
    if (anchor === undefined || anchor < 0 || c.enabled === false) continue;
    const list = shapes.get(c.entityId) ?? [];
    list.push(c);
    shapes.set(c.entityId, list);
    if (!disabled.has(c.entityId))
      for (const p of c.cells ?? ORIGIN) {
        const tile = offsetTile(grid, anchor, p);
        const bucket = occupied.get(tile) ?? [];
        bucket.push(c);
        occupied.set(tile, bucket);
      }
  }
  function layout(id: string, at?: CellOffset) {
    const anchor = anchors.get(id)!;
    const source = { x: anchor % grid.width, y: Math.floor(anchor / grid.width) };
    const pos = at ?? source;
    const index =
      pos.x < 0 || pos.x >= grid.width || pos.y < 0 || pos.y >= grid.height ? -1 : pos.y * grid.width + pos.x;
    const cells = (shapes.get(id) ?? []).flatMap((c) =>
      (c.cells ?? ORIGIN).map((p) => ({ p, c, tile: offsetTile(grid, index, p) })),
    );
    const solid = new Set(
      cells.filter((row) => row.c.response === 'block' && row.tile >= 0).map((row) => row.tile),
    );
    return cells.map(({ p, c, tile }) => {
      const conflict =
        !disabled.has(id) &&
        occupied.get(tile)?.some((other) => other.entityId !== id && shouldCollidersCollide(c, other));
      const trigger = c.response === 'trigger';
      return {
        id,
        source,
        p,
        tile,
        trigger,
        conflict,
        outside: tile < 0,
        x: tile < 0 ? pos.x + p.x : tile % grid.width,
        y: tile < 0 ? pos.y + p.y : Math.floor(tile / grid.width),
        outline: cornerOutline(trigger ? c.openCorners : exteriorCorners(grid, tile, solid, c.openCorners)),
      };
    });
  }
  const entries = [...(includeSingles ? shapes.keys() : large)]
    .filter((id) => anchors.has(id))
    .flatMap((id) => layout(id));
  return { entries, layout, large };
}
