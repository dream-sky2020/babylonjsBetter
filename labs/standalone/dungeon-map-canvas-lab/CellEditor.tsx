import { useRef, useState } from 'react';
import {
  ORIGIN,
  offsetTile,
  validCells,
  type CellOffset,
  type CellGrid,
} from '../../../core/dungeon-space/dungeonCells.ts';

const key = ({ x, y }: CellOffset) => x + ',' + y;
const modes = ['绘制', '擦除', '设置锚点'] as const;

export function CellEditor({
  value,
  change,
  grid,
  anchor,
}: {
  value: unknown;
  grid: CellGrid;
  anchor: number;
  change: (next: CellOffset[]) => void;
}) {
  const original = validCells(value) ? value : ORIGIN;
  const [draft, setDraft] = useState<CellOffset[]>();
  const [mode, setMode] = useState<(typeof modes)[number]>('绘制');
  const [width, setWidth] = useState(2),
    [height, setHeight] = useState(2);
  const [center, setCenter] = useState({ x: 0, y: 0 });
  const [error, setError] = useState('');
  const drawing = useRef(false);
  const cells = draft ?? original;
  const filled = new Set(cells.map(key));
  const projected = cells.map((p) => offsetTile(grid, anchor, p));
  const invalid = !cells.length
    ? '至少保留一格'
    : projected.includes(-1)
      ? '超出地图边界'
      : new Set(projected).size !== cells.length
        ? '环绕后格子重复'
        : '';
  const edit = (p: CellOffset) => {
    setError('');
    if (mode === '设置锚点') {
      setDraft(cells.map((c) => ({ x: c.x - p.x, y: c.y - p.y })));
      setCenter({ x: 0, y: 0 });
      setMode('绘制');
      return;
    }
    setDraft((prev) => {
      const rows = prev ?? original;
      if (mode === '擦除') return rows.filter((c) => key(c) !== key(p));
      return rows.some((c) => key(c) === key(p)) ? [...rows] : [...rows, p];
    });
  };
  const dimension = (n: number, update: (n: number) => void) => (
    <input
      type="number"
      min="1"
      max="128"
      value={n}
      onChange={(e) => update(Math.max(1, Math.min(128, Math.floor(Number(e.target.value)))))}
    />
  );
  return (
    <details className="cell-editor" open={value !== undefined || draft !== undefined}>
      <summary>
        占用范围 · {cells.length} 格 {filled.has('0,0') ? '' : '· 空锚点'}
      </summary>
      <div>
        宽 {dimension(width, setWidth)} 高 {dimension(height, setHeight)}
        <button
          type="button"
          onClick={() =>
            setDraft(
              Array.from({ length: width * height }, (_, i) => ({ x: i % width, y: Math.floor(i / width) })),
            )
          }
        >
          填满矩形
        </button>
      </div>
      <div>
        {modes.map((tool) => (
          <button key={tool} type="button" aria-pressed={mode === tool} onClick={() => setMode(tool)}>
            {tool}
          </button>
        ))}
      </div>
      <section
        className="cell-editor__grid"
        onPointerLeave={() => {
          drawing.current = false;
        }}
        onPointerUp={() => {
          drawing.current = false;
        }}
      >
        {Array.from({ length: 81 }, (_, i) => {
          const p = { x: center.x + (i % 9) - 4, y: center.y + Math.floor(i / 9) - 4 };
          const selected = filled.has(key(p));
          return (
            <button
              type="button"
              key={key(p)}
              title={key(p)}
              aria-label={'偏移 ' + key(p)}
              aria-pressed={selected}
              data-outside={offsetTile(grid, anchor, p) < 0}
              onPointerDown={(e) => {
                if (e.button === 0) {
                  drawing.current = mode !== '设置锚点';
                  edit(p);
                }
              }}
              onPointerEnter={(e) => {
                if (drawing.current && e.buttons === 1) edit(p);
              }}
              onClick={(e) => {
                if (e.detail === 0) edit(p);
              }}
            >
              {!p.x && !p.y ? '★' : ''}
            </button>
          );
        })}
      </section>
      <div>
        {['←', '↑', '↓', '→', '归中'].map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() =>
              setCenter(
                i === 4 ? { x: 0, y: 0 } : { x: center.x + [-4, 0, 0, 4][i], y: center.y + [0, -4, 4, 0][i] },
              )
            }
          >
            {label}
          </button>
        ))}
      </div>
      <small>★ 定位点可留空。设置锚点会平移本组件的格子。</small>
      <div>
        <button type="button" onClick={() => setDraft(cells.map(({ x, y }) => ({ x: -y, y: x })))}>
          旋转 90°
        </button>
        <button type="button" onClick={() => setDraft(cells.map(({ x, y }) => ({ x: -x, y })))}>
          左右翻转
        </button>
        <button type="button" onClick={() => setDraft(cells.map(({ x, y }) => ({ x, y: -y })))}>
          上下翻转
        </button>
      </div>
      <div>
        <button type="button" onClick={() => setDraft([...ORIGIN])}>
          单格
        </button>
        <button type="button" onClick={() => setDraft([])}>
          清空
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(undefined);
            setError('');
          }}
        >
          取消
        </button>
        <button
          type="button"
          disabled={!draft || !!invalid}
          onClick={() => {
            try {
              change([...cells]);
              setDraft(undefined);
              setError('');
            } catch (e) {
              setError(String(e));
            }
          }}
        >
          应用
        </button>
      </div>
      {(invalid || error) && <small role="alert">{invalid || error}</small>}
    </details>
  );
}
