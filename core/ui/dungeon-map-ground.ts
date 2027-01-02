import {
  dungeonMapTopologyColors as topologyColors,
  northTileSidePolygon,
  type DungeonMapSpaceMetrics,
} from './dungeon-map-space-geometry.ts';
type SpaceOpacity = Partial<Record<'tile' | 'edge' | 'shared' | 'point', number>>;
/**
 * 描出位于单格北侧的梯形边。调用方只需先按方向旋转画布。
 * 四个方向复用同一组尺寸，因此相邻梯形会共享完全一致的角点。
 */
export const traceTileEdgeTrapezoid = (context: CanvasRenderingContext2D, cell: number, edgeThickness: number) => {
  const [outerLeft, outerRight, innerRight, innerLeft] = northTileSidePolygon(cell, edgeThickness);
  context.beginPath();
  context.moveTo(outerLeft.x, outerLeft.y);
  context.lineTo(outerRight.x, outerRight.y);
  context.lineTo(innerRight.x, innerRight.y);
  context.lineTo(innerLeft.x, innerLeft.y);
  context.closePath();
};

export function drawDungeonTile(
  context: CanvasRenderingContext2D,
  left: number,
  top: number,
  metrics: DungeonMapSpaceMetrics,
  showGrid: boolean,
  spaceOpacity?: SpaceOpacity,
) {
  const { cell, edgeThickness } = metrics;
  context.save();
  context.globalAlpha = spaceOpacity?.tile ?? 1;
  context.fillStyle = topologyColors.background;
  context.fillRect(left, top, cell, cell);
  if (showGrid) {
    context.save();
    const tileBodySize = Math.max(0, cell - edgeThickness * 2);
    context.fillStyle = topologyColors.tile;
    context.fillRect(left + edgeThickness, top + edgeThickness, tileBodySize, tileBodySize);
    context.strokeStyle = topologyColors.outline;
    context.lineWidth = 0.75;
    context.strokeRect(
      left + edgeThickness + 0.5,
      top + edgeThickness + 0.5,
      Math.max(0, tileBodySize - 1),
      Math.max(0, tileBodySize - 1),
    );
    context.globalAlpha = spaceOpacity?.edge ?? 1;
    for (let side = 0; side < 4; side++) {
      context.save();
      context.translate(left + cell / 2, top + cell / 2);
      context.rotate((side * Math.PI) / 2);
      traceTileEdgeTrapezoid(context, cell, edgeThickness);
      context.fillStyle = topologyColors.side;
      context.fill();
      context.stroke();
      context.restore();
    }
    context.restore();
  }
  context.restore();
}

// One repeat starts at the outer corner of a shared point, half a gap before the grid line.
export function drawDungeonGroundRepeat(
  ctx: CanvasRenderingContext2D,
  metrics: DungeonMapSpaceMetrics,
  showGrid: boolean,
  spaceOpacity?: SpaceOpacity,
) {
  const { cell, gap, hasSharedLayer } = metrics;
  drawDungeonTile(ctx, gap, gap, metrics, showGrid, spaceOpacity);
  if (!showGrid || !hasSharedLayer) return;
  ctx.globalAlpha = spaceOpacity?.shared ?? 1;
  ctx.fillStyle = topologyColors.sharedEdge;
  ctx.fillRect(gap, 0, cell, gap);
  ctx.fillRect(0, gap, gap, cell);
  ctx.globalAlpha = spaceOpacity?.point ?? 1;
  ctx.fillStyle = topologyColors.point;
  ctx.fillRect(0, 0, gap, gap);
}
