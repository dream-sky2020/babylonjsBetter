/** Clockwise, matching grid.tilePoints. True permits passage in both directions. */
export const CORNERS = ['northWest', 'northEast', 'southEast', 'southWest'] as const;
export type DungeonCorner = typeof CORNERS[number];
export type OpenCorners = Record<DungeonCorner, boolean>;

export const allCorners = (open: boolean): OpenCorners => ({
  northWest: open, northEast: open, southEast: open, southWest: open,
});
export const isOpenCorners = (value: unknown): value is OpenCorners =>
  !!value && typeof value === 'object' && CORNERS.every(key => typeof (value as OpenCorners)[key] === 'boolean');

export const cornerFields = CORNERS.map((key, i) => ({
  path: 'openCorners.' + key,
  label: ['左上通行（上 ↔ 左）', '右上通行（上 ↔ 右）', '右下通行（下 ↔ 右）', '左下通行（下 ↔ 左）'][i],
  control: 'checkbox' as const, batch: { editable: true },
}));

export function combinedCorners(rows: readonly {enabled?: boolean; response: string; openCorners: OpenCorners}[]) {
  const result = allCorners(true);
  for (const row of rows) {
    if (row.enabled === false || row.response !== 'block') continue;
    for (const key of CORNERS) result[key] &&= row.openCorners[key];
  }
  return result;
}

// Normalized map coordinates, clockwise. Consecutive cuts share a midpoint.
export function cornerOutline(open: OpenCorners): [number, number][] {
  const points: [number, number][] = [];
  for (const [i, key] of CORNERS.entries()) {
    const x = i === 1 || i === 2 ? 1 : 0, y = i >= 2 ? 1 : 0;
    if (!open[key]) points.push([x, y]);
    else {
      if (!open[CORNERS[(i + 3) % 4]]) points.push(i % 2 ? [.5, y] : [x, .5]);
      points.push(i % 2 ? [x, .5] : [.5, y]);
    }
  }
  return points;
}
