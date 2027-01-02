import { allCorners, CORNERS, cornerFields, cornerOutline, isOpenCorners, type OpenCorners } from '../../../core/dungeon-space/index.ts';

export function CornerEditor({ value, change, defaultOpen }: {
  value: unknown;
  change: (corners: OpenCorners) => void;
  defaultOpen: boolean;
}) {
  const open = isOpenCorners(value) ? value : allCorners(defaultOpen);
  return <div className="map-corners">
    <div className="map-corners__tile">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <polygon points={cornerOutline(open).map(([x,y]) => [2 + x*96, 2 + y*96].join(',')).join(' ')}
          fill="#ff765340" stroke="#ff9c76" strokeWidth={2} />
      </svg>
      {CORNERS.map((key, i) => (
        <button key={key} type="button" aria-label={cornerFields[i].label}
          aria-pressed={open[key]} title={cornerFields[i].label + (open[key] ? ' · 已开放' : ' · 已封闭')}
          style={{gridArea: ['1/1','1/2','2/2','2/1'][i]}}
          onClick={() => change({...open, [key]: !open[key]})}>
          {open[key] ? '通' : '阻'}
        </button>
      ))}
    </div>
    <div>
      <strong>四角通行</strong>
      <div>点击角切换双向斜行</div>
      <div className="map-corners__tools">
        <button type="button" onClick={() => change(allCorners(true))}>全开</button>
        <button type="button" onClick={() => change(allCorners(false))}>全关</button>
        <button type="button" onClick={() => {
          const next = {...open};
          for (const key of CORNERS) next[key] = !open[key];
          change(next);
        }}>反选</button>
      </div>
    </div>
  </div>;
}
