import { DUNGEON_MINIMAP_TILE_SIZE, dungeonMinimapTileClips, type DungeonMinimapModel } from './dungeonMinimap.ts';

export function drawDungeonMinimapTiles(
  ctx: CanvasRenderingContext2D, atlas: CanvasImageSource, model: DungeonMinimapModel,
  size: number, left: number, top: number,
) {
  const tileSize = DUNGEON_MINIMAP_TILE_SIZE;
  const tile = ctx.canvas.ownerDocument.createElement('canvas');
  tile.width = tile.height = tileSize;
  const tileContext = tile.getContext('2d');
  if (!tileContext) return;

  const xAt = (column: number) => left + Math.round(column * size);
  const yAt = (row: number) => top + Math.round(row * size);
  const blocked = new Set(model.blockedTiles);
  ctx.imageSmoothingEnabled = false;

  for (const index of blocked) {
    const x = index % model.width, y = Math.floor(index / model.width);
    const dx = xAt(x), dy = yAt(y);
    const dw = xAt(x + 1) - dx, dh = yAt(y + 1) - dy;
    if (!dw || !dh) continue;

    const clips = dungeonMinimapTileClips(x, y, model.width, model.height, blocked);
    if (!clips.length) continue;
    // Compose the corner cuts at native resolution so all parts share one pixel sampling grid.
    tileContext.clearRect(0, 0, tileSize, tileSize);
    for (const { sx, sy, width, height, x, y } of clips) {
      tileContext.drawImage(atlas, sx, sy, width, height, x, y, width, height);
    }
    ctx.drawImage(tile, dx, dy, dw, dh);
  }
}
