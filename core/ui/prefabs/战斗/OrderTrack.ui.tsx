import type { CSSProperties } from 'react';
import { prefab, read, type Props } from './hud';

export default function OrderTrack(p: Props) {
  const v = read(p);
  const current = Math.max(0, Number(v('current')));
  const total = Math.max(1, Number(v('total')));
  const round = Number(v('round'));
  const splitRatio = Math.min(100, Math.max(0, Number(v('nextRoundSplit'))));
  const progress = Math.min(100, Math.max(0, (current / total) * 100));

  return (
    <div data-ui-part="root"
      className="cb-order-track"
      style={{
        '--track-accent': String(v('accent')),
        '--track-fill': String(v('fill')),
      } as CSSProperties}
    >
      {/* 左侧紧凑回合标识 */}
      <div data-ui-part="round" className="cb-ot-round">
        <small data-ui-part="round-label">ROUND</small>
        <b data-ui-part="round-number">{String(round).padStart(2, '0')}</b>
      </div>

      {/* 行动流逝轨道 */}
      <div data-ui-part="rail" className="cb-ot-rail">
        {/* 已推进进度 */}
        <div data-ui-part="progress" className="cb-ot-progress" style={{ width: `${progress}%` }} />

        {/* 当前行动游标 */}
        <div data-ui-part="cursor" className="cb-ot-cursor" style={{ left: `${progress}%` }} />

        {/* 下一回合分界刻度线（0 表示不显示） */}
        {splitRatio > 0 && splitRatio < 100 && (
          <div data-ui-part="split" className="cb-ot-split" style={{ left: `${splitRatio}%` }}>
            <span data-ui-part="next-round">R{round + 1}</span>
          </div>
        )}
      </div>
    </div>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('order-track', '行动顺序进度条', 860, 28, {
  round: ['当前回合', 1],
  current: ['当前行动索引', 1],
  total: ['总行动槽位数', 8],
  nextRoundSplit: ['下回合分界百分比 (0~100)', 62],
});
