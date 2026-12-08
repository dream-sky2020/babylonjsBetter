export const pixelPanelScale = { min: 0.5, max: 4, step: 0.5, defaultValue: 1 };

/** Keep the tile size independent of the space available to display it. */
export function getPixelPanelGrid(
  image: Pick<HTMLImageElement, 'naturalWidth' | 'naturalHeight'>, slice: number, scale: number, logicalWidth: number, logicalHeight: number,
  width: number, height: number,
) {
  const axis = (source: number, logical: number, physical: number) => {
    const physicalScale = scale * physical / logical;
    const corner = Math.max(1, Math.round(slice * physicalScale));
    const tile = Math.max(1, Math.round((source - 2 * slice) * physicalScale));
    const split = Math.round(physical / 2);
    const start = Math.min(corner, split);
    const end = Math.max(physical - corner, split);
    // Center the repeating pattern and clip the partial tiles at each end.
    const remaining = (end - start) % tile;
    const inset = remaining ? Math.floor((tile - remaining) / 2) : 0;
    return {
      source: [0, slice, source - slice, source],
      output: [0, start, end, physical],
      tileSize: [corner, tile, corner],
      tileOrigin: [0, start - inset, physical - corner],
    };
  };
  return { x: axis(image.naturalWidth, logicalWidth, width), y: axis(image.naturalHeight, logicalHeight, height) };
}

export function getPixelPanelOutputSize(output: HTMLCanvasElement, limit = 4096) {
  const bounds = output.getBoundingClientRect();
  const logicalWidth = output.clientWidth;
  const logicalHeight = output.clientHeight;
  if (!logicalWidth || !logicalHeight || !bounds.width || !bounds.height) return;
  const density = Math.min(window.devicePixelRatio, limit / Math.max(bounds.width, bounds.height));
  return { logicalWidth, logicalHeight,
    width: Math.max(1, Math.round(bounds.width * density)), height: Math.max(1, Math.round(bounds.height * density)) };
}

export function drawNearestPixelFrame(output: HTMLCanvasElement, image: HTMLImageElement, slice: number, scale: number) {
  const size = getPixelPanelOutputSize(output);
  const drawing = output.getContext('2d');
  if (!size || !drawing) return false;
  const { logicalWidth, logicalHeight, width, height } = size;
  if (output.width !== width) output.width = width;
  if (output.height !== height) output.height = height;
  drawing.clearRect(0, 0, width, height);
  drawing.imageSmoothingQuality = 'high';
  const { x, y } = getPixelPanelGrid(image, slice, scale, logicalWidth, logicalHeight, width, height);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      if (row === 1 && column === 1) continue;
      const sx = x.source[column], sy = y.source[row];
      const sw = x.source[column + 1] - sx, sh = y.source[row + 1] - sy;
      const left = x.output[column], top = y.output[row];
      const right = x.output[column + 1], bottom = y.output[row + 1];
      if (left === right || top === bottom) continue;
      const w = x.tileSize[column], h = y.tileSize[row];
      drawing.save();
      drawing.beginPath();
      drawing.rect(left, top, right - left, bottom - top);
      drawing.clip();
      drawing.imageSmoothingEnabled = w < sw || h < sh;
      for (let dy = y.tileOrigin[row]; dy < bottom; dy += h) {
        for (let dx = x.tileOrigin[column]; dx < right; dx += w) {
          drawing.drawImage(image, sx, sy, sw, sh, dx, dy, w, h);
        }
      }
      drawing.restore();
    }
  }
  return true;
}
