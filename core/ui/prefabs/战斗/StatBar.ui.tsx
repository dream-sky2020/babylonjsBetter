import {statBarView} from '../../../../config/uiPreviewPresets/scripts/combat/hud.logic';
import type { CSSProperties } from 'react';
import { prefab, read, type Props } from './hud';

export default function StatBar(p: Props) {
  const {value,max,label,pct,isDanger} = statBarView(p);
  const v = read(p);
  return (
    <div data-ui-part="root"
      className="cb-stat-bar"
      data-danger={isDanger ? '1' : '0'}
      style={{
        '--stat-color': String(v('accent')),
        '--ink': String(v('fill')),
      } as CSSProperties}
    >
      <div data-ui-part="fill" className="cb-sb-fill" style={{ width: `${pct}%` }} />
      <div data-ui-part="content" className="cb-sb-content">
        <span data-ui-part="label" className="cb-sb-label">{label}</span>
        <b data-ui-part="value" className="cb-sb-val">
          {value} / {max}
        </b>
      </div>
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('stat-bar', '属性资源条', 240, 26, {
  label: ['资源名称（血肉/油脂/部位）', '血肉'],
  value: ['当前数值', 82],
  max: ['上限数值', 100],
  dangerPct: ['低值警告阈值百分比 (0关闭)', 25],
});
