import type { BoardCell } from './paintDungeonMinimapBoard.ts';

export type BoardRegion = BoardCell & { width: number; height: number };
export type MinimapSelection = {
  format: 'dungeon-minimap-selection';
  version: 1;
  origin: BoardCell;
  width: number;
  height: number;
  blockedTiles: number[];
};

export function regionBetween(start: BoardCell, end: BoardCell): BoardRegion {
  return {
    x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x) + 1, height: Math.abs(start.y - end.y) + 1,
  };
}

export function exportMinimapSelection(blocked: ReadonlySet<number>, columns: number, region: BoardRegion): MinimapSelection {
  const { x, y, width, height } = region;
  const blockedTiles: number[] = [];
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      if (blocked.has((y + row) * columns + x + column)) blockedTiles.push(row * width + column);
    }
  }
  return { format: 'dungeon-minimap-selection', version: 1, origin: { x, y }, width, height, blockedTiles };
}

export function readMinimapSelection(text: string): MinimapSelection {
  let data: Partial<MinimapSelection> | null;
  try { data = JSON.parse(text); }
  catch { throw new Error('剪贴板内容不是有效的 JSON。'); }

  if (!data || data.format !== 'dungeon-minimap-selection' || data.version !== 1) {
    throw new Error('需要地牢小地图选区 JSON（版本 1）。');
  }
  const { origin, width, height, blockedTiles } = data;
  if (!origin || !Number.isSafeInteger(origin.x) || !Number.isSafeInteger(origin.y) || origin.x < 0 || origin.y < 0
    || typeof width !== 'number' || !Number.isSafeInteger(width) || width < 1
    || typeof height !== 'number' || !Number.isSafeInteger(height) || height < 1
    || !Number.isSafeInteger(width * height) || !Array.isArray(blockedTiles)
    || !blockedTiles.every(index => Number.isSafeInteger(index) && index >= 0 && index < width * height)) {
    throw new Error('选区坐标、尺寸或障碍格索引无效。');
  }
  return { format: data.format, version: data.version, origin, width, height, blockedTiles };
}

export function resolveMinimapPasteRegion(
  source: MinimapSelection, target: BoardCell | null, columns: number, rows: number,
): BoardRegion {
  const { x, y } = target ?? source.origin;
  const { width, height } = source;
  if (x < 0 || y < 0 || width > columns - x || height > rows - y) {
    throw new Error(`粘贴范围超出 ${columns}×${rows} 棋盘。请重新选择起点。`);
  }
  return { x, y, width, height };
}

export function replaceMinimapRegion(
  blocked: ReadonlySet<number>, columns: number, region: BoardRegion, blockedTiles: readonly number[],
): ReadonlySet<number> {
  const next = new Set(blocked);
  const { x, y, width, height } = region;
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) next.delete(row * columns + column);
  }
  for (const tile of blockedTiles) next.add((y + Math.floor(tile / width)) * columns + x + tile % width);
  return next;
}
