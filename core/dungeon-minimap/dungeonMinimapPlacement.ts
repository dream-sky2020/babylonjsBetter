type Size = { width: number; height: number };
type Layout = Size & { x: number; y: number };

export const DUNGEON_MINIMAP_OFFSET_LIMIT = 1280;
export type DungeonMinimapPosition = { centered: boolean; offsetX: number; offsetY: number };

export const isDungeonMinimapOffset = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= DUNGEON_MINIMAP_OFFSET_LIMIT;

/** Resolve the artwork's position relative to the authored UI node. */
export function resolveDungeonMinimapOffset(
  node: Layout, size: Size, canvas: Size | undefined, position: DungeonMinimapPosition,
) {
  const { centered, offsetX, offsetY } = position;
  const area = canvas ? { x: 0, y: 0, ...canvas } : node;
  const x = (centered ? area.x + (area.width - size.width) / 2 : node.x + node.width - size.width) + offsetX;
  const y = (centered ? area.y + (area.height - size.height) / 2 : node.y) + offsetY;
  const moved = centered || offsetX !== 0 || offsetY !== 0;
  if (!canvas || !moved) return { left: x - node.x, top: y - node.y };

  const within = (coordinate: number, container: number, extent: number) =>
    Math.max(0, Math.min(coordinate, container - extent));
  return {
    left: within(x, canvas.width, size.width) - node.x,
    top: within(y, canvas.height, size.height) - node.y,
  };
}
