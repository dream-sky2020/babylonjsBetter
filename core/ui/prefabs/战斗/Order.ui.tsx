import {orderView} from '../../../../config/uiPreviewPresets/scripts/combat/hud.logic';
import { resolveAppAssetUrl } from '../../../resources/appAssetUrl';
import { Frame, prefab, type Props } from './hud';

export default function Order(p: Props) {
  const {round,currentUnits,nextUnits} = orderView(p);
  const renderCard = (unit: typeof currentUnits[number]) => (
    <button data-ui-part="unit" data-ui-key={unit.id}
      key={unit.id}
      type="button"
      className="cb-tl-card"
      data-side={unit.side}
      data-current={unit.isCurrent ? '1' : '0'}
      data-done={unit.isDone ? '1' : '0'}
      data-next={unit.isNextRound ? '1' : '0'}
      title={`${unit.name}${unit.isNextRound ? '（下回合预览）' : ''}`}
      onClick={() => p.onAction?.(unit.action)}
    >
      <div data-ui-part="avatar" className="cb-tl-avatar">
        {unit.avatar ? (
          <img data-ui-part="image" src={resolveAppAssetUrl(unit.avatar)} alt={unit.name} />
        ) : (
          <span data-ui-part="initials">{unit.name.slice(0, 1)}</span>
        )}
      </div>
      <span data-ui-part="name" className="cb-tl-name">{unit.name}</span>
      {unit.isCurrent && <i data-ui-part="cursor" className="cb-tl-cursor" aria-hidden="true" />}
    </button>
  );

  return (
    <Frame view={p} kind="order">
      {/* 左侧紧凑回合徽章 */}
      <div data-ui-part="round" className="cb-tl-round" aria-label={`第 ${round} 回合`}>
        <small data-ui-part="round-label">ROUND</small>
        <b data-ui-part="round-number">{String(round).padStart(2, '0')}</b>
      </div>

      {/* 横向行动方框轨道 */}
      <div data-ui-part="track" className="cb-tl-track" role="list">
        {currentUnits.map(renderCard)}

        {/* 下一回合分割线与预览队列 */}
        {nextUnits.length > 0 && (
          <>
            <div data-ui-part="divider" className="cb-tl-divider" title={`第 ${round + 1} 回合预测`}>
              <span data-ui-part="next-round">R{round + 1}</span>
            </div>
            {nextUnits.map(renderCard)}
          </>
        )}
      </div>
    </Frame>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('order', '行动序列轴', 860, 84, {
  round: ['当前回合', 1],
  index: ['当前行动序号（从 0 开始）', 0],
  order: [
    '本回合队列（id:名:ally/enemy:图）',
    'p1:角色 A:ally|p2:角色 B:ally|m1:蜘蛛:enemy|p3:角色 C:ally|m2:飞龙:enemy',
  ],
  nextOrder: [
    '下回合预览（格式同上）',
    'p1:角色 A:ally|m2:飞龙:enemy|p2:角色 B:ally|m1:蜘蛛:enemy',
  ],
});
