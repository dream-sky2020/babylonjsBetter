import { reader as read, type ViewProps as Props } from '../shared/fields.logic.ts';
export function statBarView(p: Props) {
  const v = read(p);
  const label = String(v('label'));
  const value = Math.max(0, Number(v('value')));
  const max = Math.max(1, Number(v('max')));
  const pct = Math.min(100, (value / max) * 100);
  const dangerThreshold = Number(v('dangerPct'));
  const isDanger = dangerThreshold > 0 && pct <= dangerThreshold;

  return { value, max, label, pct, isDanger };
}
export function turnView(p: Props) {
  const v = read(p);
  const phase = String(v('phase') ?? '');
  const current = String(v('currentTeamName') ?? '');
  const next = String(v('nextTeamName') ?? '');
  const pending = String(v('pendingTeamNames') ?? '');
  // Keep the original two-side layout for existing presets without team names.
  const named = Boolean(current || next);
  const names = named ? [current || '无', next || '无'] : [String(v('ally')), String(v('enemy'))];
  const roles = named ? ['current-team', 'next-team'] : ['ally', 'enemy'];
  const active = named ? 0 : Number(v('current'));
  const labels = named
    ? ['当前行动队伍', '下个行动队伍']
    : names.map((_, i) => (i === active ? '行动中' : '等待'));
  return { names, roles, named, active, phase, pending, labels };
}
export function playerView(p: Props) {
  const v = read(p);
  const max = Number(v('flesh'));
  const hp = Math.max(0, max - Number(v('loss')));
  return { max, hp };
}
const menus = {
  main: ['attack', 'skills', 'items', 'guard', 'escape'],
  skills: ['sword', 'thrust', 'fire', 'back'],
  items: ['potion', 'bottle', 'back'],
};
export function commandsView(p: Props) {
  const v = read(p);
  const menu = v('menu');
  const page = menu === 'skills' || menu === 'items' ? menu : 'main';
  const locked = Boolean(Number(v('locked')));
  const back = page === 'main' ? undefined : 'combat:menu:main';
  const label = page === 'main' ? '行动列表' : String(v(page)) + '列表';
  const buttons = menus[page].map((key) => ({
    key,
    selected: v('selected') === key,
    disabled: locked || v(key + 'Ready') === 0,
    action:
      key === 'back'
        ? 'combat:menu:main'
        : 'combat:' + (['skills', 'items'].includes(key) ? 'menu:' : 'select:') + key,
    title: String(v(key)),
    cost: String(v(key + 'Cost') ?? ''),
  }));
  const confirmDisabled = !Number(v('canConfirm')),
    confirmAction = 'combat:confirm';
  return { buttons, back, label, confirmDisabled, confirmAction };
}
export function orderTrackView(p: Props) {
  const v = read(p);
  const current = Math.max(0, Number(v('current')));
  const total = Math.max(1, Number(v('total')));
  const round = Number(v('round'));
  const splitRatio = Math.min(100, Math.max(0, Number(v('nextRoundSplit'))));
  const progress = Math.min(100, Math.max(0, (current / total) * 100));

  return { round, progress, splitRatio };
}
export function orderPortraitView(p: Props) {
  const v = read(p);
  const name = String(v('name'));
  const image = String(v('image'));
  const side = String(v('side')) === 'enemy' ? 'enemy' : 'ally';
  const state = String(v('state')); // normal | active | done | next
  const tag = String(v('tag'));

  const action = 'combat:portrait:' + (v('unitId') || name);
  return { name, image, side, state, tag, action };
}
interface TimelineUnit {
  id: string;
  name: string;
  side: 'ally' | 'enemy';
  avatar?: string;
}

/** 解析格式: "id:名称:ally|enemy:图片路径(可选)"，同时向下兼容纯文本 "角色 A|角色 B" */
function parseUnits(raw: string, prefix: string): TimelineUnit[] {
  if (!raw.trim()) return [];
  return raw.split('|').map((item, i) => {
    const parts = item.trim().split(':');
    if (parts.length >= 2) {
      return {
        id: parts[0] || `${prefix}_${i}`,
        name: parts[1] || '未知',
        side: parts[2] === 'enemy' ? 'enemy' : 'ally',
        avatar: parts[3] ? parts[3] : undefined,
      };
    }
    return {
      id: `${prefix}_${i}`,
      name: item.trim(),
      side: i >= 3 ? 'enemy' : 'ally', // 兼容旧纯文本默认前3我方后敌方
    };
  });
}

export function orderView(p: Props) {
  const v = read(p);
  const round = Number(v('round'));
  const current = Number(v('index'));
  const currentUnits = parseUnits(String(v('order')), 'cur').map((unit, i) => ({
    ...unit,
    isCurrent: i === current,
    isDone: i < current,
    isNextRound: false,
    action: 'combat:inspect:' + unit.id,
  }));
  const nextUnits = parseUnits(String(v('nextOrder')), 'next').map((unit) => ({
    ...unit,
    isCurrent: false,
    isDone: false,
    isNextRound: true,
    action: 'combat:inspect:' + unit.id,
  }));

  return { round, currentUnits, nextUnits };
}
export function targetsView(p: Props) {
  const v = read(p);
  const visible = p.runtime.mode === 'edit' || Boolean(Number(v('showTargets')));
  const targets = ['head', 'body', 'tail'].map((id, i) => {
    const hp = Number(v(id));
    return {
      id,
      hp,
      name: String(v(id + 'Name')),
      max: Number(v(id + 'Max')),
      disabled: hp <= 0 || Boolean(Number(v('locked'))),
      selected: Number(v('target')) === i,
      action: 'combat:target:' + i,
    };
  });
  return { visible, targets };
}
