export type BoardCell = { x: number; y: number };

/** Fill the cells between pointer samples so a fast stroke stays continuous. */
export function paintDungeonMinimapBoard(
  occupied: ReadonlySet<number>, width: number, from: BoardCell, to: BoardCell, block: boolean,
): ReadonlySet<number> {
  let { x, y } = from;
  const dx = Math.abs(to.x - x), dy = -Math.abs(to.y - y);
  const stepX = Math.sign(to.x - x), stepY = Math.sign(to.y - y);
  let error = dx + dy;
  let next: Set<number> | undefined;
  for (;;) {
    const index = y * width + x;
    if ((next ?? occupied).has(index) !== block) {
      next ??= new Set(occupied);
      if (block) next.add(index);
      else next.delete(index);
    }
    if (x === to.x && y === to.y) return next ?? occupied;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += stepX; }
    if (twice <= dx) { error += dx; y += stepY; }
  }
}
