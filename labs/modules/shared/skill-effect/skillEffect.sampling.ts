export type Point = { x: number; y: number };

export function snapPoint(p: Point, cell: number): Point {
  return { x: Math.round(p.x / cell) * cell, y: Math.round(p.y / cell) * cell };
}

export function scatterPoint(p: Point, radius: number): Point {
  if (!radius) return p;
  const r = radius * Math.sqrt(Math.random()), angle = Math.random() * Math.PI * 2;
  return { x: p.x + r * Math.cos(angle), y: p.y + r * Math.sin(angle) };
}

// Carry the unused distance across turns. Skip excess samples on large pointer jumps.
export function dragSamples(start: Point, end: Point, spacing: number, carried: number) {
  const dx = end.x - start.x, dy = end.y - start.y;
  const distance = Math.hypot(dx, dy);
  const count = Math.floor((carried + distance) / spacing);
  const points: Point[] = [];
  for (let i = Math.max(1, count - 11); i <= count; i++) {
    const t = (i * spacing - carried) / distance;
    points.push({ x: start.x + dx * t, y: start.y + dy * t });
  }
  return { points, carried: (carried + distance) % spacing };
}
