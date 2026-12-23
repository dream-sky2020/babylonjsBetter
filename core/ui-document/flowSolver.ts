import type { UiNode } from './uiDocument.types.ts';
import type { layoutDefaults } from './uiAutoLayout.ts';
type Settings = typeof layoutDefaults;
type Size = { width: number; height: number };
type Box = Size & { x: number; y: number };
const num = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : fallback;
const offset = (align: string, delta: number) =>
  Math.max(0, delta) * (align === 'end' ? 1 : align === 'center' ? 0.5 : 0);
function axis(node: UiNode, s: Size, x: boolean) {
  const p = node.props,
    key = x ? 'Width' : 'Height',
    dir = x ? 'X' : 'Y';
  const low = Math.max(8, num(p['min' + key])),
    high = Math.max(low, num(p['max' + key]) || Infinity);
  const limit = (v: number) => Math.min(high, Math.max(low, v));
  const before = num(p[x ? 'marginLeft' : 'marginTop']),
    after = num(p[x ? 'marginRight' : 'marginBottom']);
  const value = limit(num(p['preferred' + key]) || (x ? s.width : s.height));
  return {
    value,
    limit,
    before,
    after,
    outer: value + before + after,
    grow: num(p['grow' + dir]),
    shrink: num(p['shrink' + dir]),
  };
}
type Axis = ReturnType<typeof axis>;
// Reassign unused space when an item reaches its min or max.
function distribute(items: Axis[], delta: number) {
  const key = delta > 0 ? 'grow' : 'shrink';
  let active = items.filter((a) => a[key]);
  while (active.length && Math.abs(delta) > 0.001) {
    const total = active.reduce((n, a) => n + a[key], 0),
      start = delta;
    active = active.filter((a) => {
      const desired = a.value + (start * a[key]) / total,
        next = a.limit(desired);
      delta -= next - a.value;
      a.outer += next - a.value;
      a.value = next;
      return desired === next;
    });
  }
  return delta;
}
export function solveFlow(p: Settings, size: Size, children: UiNode[], sizes: Size[]) {
  const boxes = new Map<string, Box>(),
    px = p.paddingLeft + p.paddingRight,
    py = p.paddingTop + p.paddingBottom;
  const w = Math.max(0, size.width - px),
    h = Math.max(0, size.height - py);
  const list = children.map((node, i) => ({
    node,
    source: sizes[i],
    x: axis(node, sizes[i], true),
    y: axis(node, sizes[i], false),
  }));
  if (p.reverse) list.reverse();
  const finish = (cw: number, ch: number) => {
    const extent = { width: cw + px, height: ch + py };
    return {
      boxes,
      extent,
      size: {
        width: p.fitWidth ? Math.max(8, extent.width) : size.width,
        height: p.fitHeight ? Math.max(8, extent.height) : size.height,
      },
    };
  };
  if (!list.length) return finish(0, 0);
  if (p.flow === 'grid') {
    const cols = Math.max(
      1,
      Math.min(
        4096,
        Math.floor(
          p.autoColumns && !p.fitWidth ? (w + p.gapX) / (Math.max(8, p.cellWidth) + p.gapX) : num(p.columns, 1),
        ),
      ),
    );
    const occupied = new Set<number>();
    let cursor = 0,
      rows = 0,
      used = 0;
    const cells = list.map((item) => {
      const span = Math.min(cols, Math.max(1, Math.floor(num(item.node.props.colSpan, 1))));
      const tall = Math.max(1, Math.min(128, Math.floor(num(item.node.props.rowSpan, 1))));
      while (true) {
        if ((cursor % cols) + span > cols) {
          cursor += cols - (cursor % cols);
          continue;
        }
        let i = 0;
        while (i < span && !occupied.has(cursor + i)) i++;
        if (i === span) break;
        cursor += i + 1;
      }
      const col = cursor % cols,
        row = Math.floor(cursor / cols);
      for (let y = 0; y < tall; y++) for (let x = 0; x < span; x++) occupied.add(cursor + y * cols + x);
      rows = Math.max(rows, row + tall);
      used = Math.max(used, col + span);
      cursor += span;
      return { ...item, col, row, span, tall };
    });
    const cw = Math.max(8, p.fitCells && !p.fitWidth ? (w + p.gapX) / cols - p.gapX : p.cellWidth);
    const ch = Math.max(8, p.fitCells && !p.fitHeight ? (h + p.gapY) / rows - p.gapY : p.cellHeight);
    const width = used * (cw + p.gapX) - p.gapX,
      height = rows * (ch + p.gapY) - p.gapY;
    const last = Math.max(...cells.map((c) => c.row));
    const count = Math.max(...cells.filter((c) => c.row === last).map((c) => c.col + c.span));
    const lastShift = cells.some((c) => c.tall > 1) ? 0 : offset(p.lastAlign, (used - count) * (cw + p.gapX));
    for (const { node, x, y, col, row, span, tall } of cells) {
      const availableX = span * (cw + p.gapX) - p.gapX - x.before - x.after,
        availableY = tall * (ch + p.gapY) - p.gapY - y.before - y.after;
      const own = String(node.props.alignSelf || 'auto');
      let widthCell = x.limit(own === 'auto' ? availableX : x.value),
        heightCell = y.limit(own === 'auto' ? availableY : y.value);
      if (node.props.uiLockAspect) {
        const ratio = x.value / y.value;
        widthCell = x.limit(Math.min(widthCell, heightCell * ratio));
        heightCell = y.limit(widthCell / ratio);
      }
      boxes.set(node.id, {
        x:
          p.paddingLeft +
          offset(p.alignX, p.fitWidth ? 0 : w - width) +
          col * (cw + p.gapX) +
          x.before +
          (row === last ? lastShift : 0) +
          offset(own, availableX - widthCell),
        y:
          p.paddingTop +
          offset(p.alignY, p.fitHeight ? 0 : h - height) +
          row * (ch + p.gapY) +
          y.before +
          offset(own, availableY - heightCell),
        width: widthCell,
        height: heightCell,
      });
    }
    return finish(width, height);
  }
  const row = p.flow === 'horizontal',
    main = row ? 'x' : 'y',
    cross = row ? 'y' : 'x';
  const gap = row ? p.gapX : p.gapY,
    between = row ? p.gapY : p.gapX;
  const length = row ? w : h,
    breadth = row ? h : w,
    fit = row ? p.fitWidth : p.fitHeight,
    fitCross = row ? p.fitHeight : p.fitWidth;
  const lines: { items: typeof list; length: number; breadth: number; base: number }[] = [];
  for (const item of list) {
    let line = lines.at(-1);
    if (!line || (p.wrap && !fit && line.length + gap + item[main].outer > length)) {
      line = { items: [], length: 0, breadth: 0, base: 0 };
      lines.push(line);
    }
    line.length += item[main].outer + (line.items.length ? gap : 0);
    line.items.push(item);
  }
  // Baseline is estimated from the first line's font metrics in layout pixels.
  const baseline = (item: (typeof list)[number]) => {
    const props = item.node.props,
      font = num(props.fontSize, 20),
      height = num(props.lineHeight) || font * 1.2;
    const top = num(props.padTop),
      space = item.y.value - top - num(props.padBottom) - height;
    const align = props.vertical === 'flex-start' ? 'start' : props.vertical === 'flex-end' ? 'end' : 'center';
    return item.y.before + top + offset(align, space) + height / 2 + font * 0.35;
  };
  for (const line of lines) {
    if (!fit)
      line.length =
        length -
        distribute(
          line.items.map((i) => i[main]),
          length - line.length,
        );
    for (const item of line.items) {
      if (item.node.props.uiLockAspect) {
        const a = item[cross],
          ratio = item.source.width / item.source.height;
        a.value = a.limit(item[main].value * (row ? 1 / ratio : ratio));
        a.outer = a.before + a.value + a.after;
      }
      if (p.baseline && row) line.base = Math.max(line.base, baseline(item));
    }
    line.breadth = Math.max(...line.items.map((i) => i[cross].outer + (line.base ? line.base - baseline(i) : 0)));
  }
  const total = lines.reduce((sum, l) => sum + l.breadth, 0) + (lines.length - 1) * between;
  let pos =
    (row ? p.paddingTop : p.paddingLeft) +
    (lines.length > 1 && !fitCross ? offset(row ? p.alignY : p.alignX, breadth - total) : 0);
  for (const line of lines) {
    const spare = fit ? 0 : Math.max(0, length - line.length),
      n = line.items.length;
    const even = p.justify === 'evenly',
      spread = p.justify === 'between' && n > 1;
    const extra = even ? spare / (n + 1) : spread ? spare / (n - 1) : 0;
    let cursor =
      (row ? p.paddingLeft : p.paddingTop) + (even ? extra : spread ? 0 : offset(row ? p.alignX : p.alignY, spare));
    for (const item of line.items) {
      const a = item[main],
        b = item[cross],
        own = String(item.node.props.alignSelf || 'auto');
      const align = own === 'auto' ? (row ? p.alignY : p.alignX) : own;
      const space = (lines.length === 1 && !fitCross ? breadth : line.breadth) - b.before - b.after;
      const value =
        (own === 'stretch' || (p.stretchCross && own === 'auto')) && !item.node.props.uiLockAspect
          ? b.limit(space)
          : b.value;
      const origin =
        pos + b.before + (line.base && own === 'auto' ? line.base - baseline(item) : offset(align, space - value));
      boxes.set(
        item.node.id,
        row
          ? { x: cursor + a.before, y: origin, width: a.value, height: value }
          : { y: cursor + a.before, x: origin, height: a.value, width: value },
      );
      cursor += a.outer + gap + extra;
    }
    pos += line.breadth + between;
  }
  const max = Math.max(...lines.map((l) => l.length));
  return row ? finish(max, total) : finish(total, max);
}
