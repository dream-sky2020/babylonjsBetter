import { resolveAppAssetUrl } from '../../../resources/appAssetUrl';
import { prefab, read, type Props } from './hud';

export default function Portrait(p: Props) {
  const v = read(p);
  const name = String(v('name'));
  const image = String(v('image'));
  const side = String(v('side')) === 'enemy' ? 'enemy' : 'ally';
  const state = String(v('state')); // normal | active | done | next
  const tag = String(v('tag'));

  return (
    <button data-ui-part="root"
      type="button"
      className="cb-portrait"
      data-side={side}
      data-state={state}
      style={{ '--selection': String(v('accent')), '--ink': String(v('fill')) } as React.CSSProperties}
      onClick={() => p.onAction?.(`combat:portrait:${v('unitId') || name}`)}
    >
      {/* 顶部角标（如 R2 下回合标记 / 速度值 / 意图） */}
      {tag && <span data-ui-part="tag" className="cb-pt-tag">{tag}</span>}

      {/* 头像主体 */}
      <div data-ui-part="avatar" className="cb-pt-avatar">
        {image ? (
          <img data-ui-part="image" src={resolveAppAssetUrl(image)} alt={name} />
        ) : (
          <span data-ui-part="initials">{name.slice(0, 1)}</span>
        )}
      </div>

      {/* 底部名称条 */}
      <span data-ui-part="name" className="cb-pt-name">{name}</span>
    </button>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const ui = prefab('portrait', '战斗头像框', 72, 84, {
  unitId: ['单位 ID', 'p1'],
  name: ['名称', '角色 A'],
  image: ['头像图片地址', ''],
  side: ['阵营 (ally / enemy)', 'ally'],
  state: ['状态 (normal / active / done / next)', 'normal'],
  tag: ['角标文字（如 R2 / 意图）', ''],
});
