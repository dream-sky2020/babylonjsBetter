// Local HUD interaction samples only. These numbers do not define combat rules.
const parts = ['龙首', '躯体', '龙尾'];
const actions = {
  attack: { menu: 'main', name: '攻击', detail: '普通攻击选中的部位。', requiresTarget: true, damage: 20 },
  guard: { menu: 'main', name: '防御', detail: '结束我方行动，抵挡一半反击伤害。', requiresTarget: false },
  escape: { menu: 'main', name: '逃跑', detail: '离开本次战斗。', requiresTarget: false },
  sword: { menu: 'skills', name: '斩击', detail: '挥剑斩击选中的部位。', requiresTarget: true, damage: 24 },
  thrust: { menu: 'skills', name: '突刺', detail: '集中力量，穿透目标护甲。', requiresTarget: true, damage: 25 },
  fire: { menu: 'skills', name: '火球术', detail: '消耗 10 点油脂，发射火球。', requiresTarget: true, damage: 40 },
  potion: { menu: 'items', name: '治疗药水', detail: '消耗一瓶药水，恢复自身血肉。', requiresTarget: false },
  bottle: { menu: 'items', name: '油脂瓶', detail: '消耗一瓶油脂，补充自身油脂。', requiresTarget: false },
} as const;
type Command = keyof typeof actions;
type Menu = (typeof actions)[Command]['menu'];
export function createCombatPreview() {
  return {
    round: 1,
    enemyTurn: false,
    hp: [60, 100, 50],
    target: -1,
    menu: 'main' as Menu,
    selected: null as Command | null,
    loss: 18,
    grease: 20,
    potions: 3,
    bottles: 2,
    guarding: false,
    escaped: false,
    normal: 1,
    extra: 1,
    last: '战斗开始。',
    message: '轮到你了，请选择行动。',
  };
}
type State = ReturnType<typeof createCombatPreview>;
const won = (s: State) => s.hp.every((h) => h === 0);
const ended = (s: State) => s.escaped || won(s) || s.loss >= 100;
function available(s: State, id: Command) {
  switch (id) {
    case 'fire':
      return s.grease >= 10;
    case 'potion':
      return s.potions > 0 && s.loss > 0;
    case 'bottle':
      return s.bottles > 0 && s.grease < 20;
    default:
      return true;
  }
}
export function runCombatPreview(s: State, action: string): State {
  const [prefix, op, key] = action.split(':');
  if (prefix !== 'combat') return s;
  if (op === 'reset' || (op === 'confirm' && ended(s))) return createCombatPreview();
  if (ended(s)) return s;
  if (s.enemyTurn) {
    if (op !== 'confirm') return s;
    const loss = Math.min(100, s.loss + (s.guarding ? 8 : 16));
    return {
      ...s,
      last: s.message,
      message: loss === 100 ? '角色 A 战斗不能。' : '巨龙反击，角色 A 损失 ' + (loss - s.loss) + ' 点血肉。',
      enemyTurn: false,
      guarding: false,
      loss,
      round: s.round + 1,
      normal: loss === 100 ? 0 : 1,
      extra: loss === 100 ? 0 : 1,
    };
  }
  if (op === 'menu') {
    if (key === 'main' || key === 'skills' || key === 'items') {
      return { ...s, menu: key, selected: null, target: -1 };
    }
  }
  if (op === 'target') {
    const target = Number(key);
    return s.selected && actions[s.selected].requiresTarget && key && s.hp[target] > 0 ? { ...s, target } : s;
  }
  if (op === 'select' && Object.hasOwn(actions, key)) {
    const id = key as Command;
    return actions[id].menu === s.menu && available(s, id) ? { ...s, selected: id, target: -1 } : s;
  }
  if (op !== 'confirm' || !s.selected || !available(s, s.selected)) return s;
  const next: State = { ...s, hp: [...s.hp], last: s.message, menu: 'main', selected: null, target: -1 };
  const command = actions[s.selected];
  if (command.requiresTarget) {
    if (!(s.hp[s.target] > 0)) return s;
    const damage = Math.min(s.hp[s.target], command.damage);
    if (s.selected === 'fire') next.grease -= 10;
    next.hp[s.target] -= damage;
    next.message = command.name + '命中' + parts[s.target] + '，造成 ' + damage + ' 点血肉损失。';
    if (won(next)) next.message = '巨龙倒下，我方获胜！';
  } else if (s.selected === 'potion') {
    next.potions--;
    next.loss = Math.max(0, s.loss - 30);
    next.message = '使用药水，恢复 ' + (s.loss - next.loss) + ' 点血肉。';
  } else if (s.selected === 'bottle') {
    next.bottles--;
    next.grease = Math.min(20, s.grease + 10);
    next.message = '使用油脂瓶，恢复 ' + (next.grease - s.grease) + ' 点油脂。';
  } else if (s.selected === 'guard') {
    next.guarding = true;
    next.message = '我方防御，结束行动。';
  } else if (s.selected === 'escape') {
    next.escaped = true;
    next.message = '我方已撤离战斗。';
  }
  if (next.guarding || ended(next)) next.normal = next.extra = 0;
  else if (s.normal) next.normal--;
  else next.extra--;
  next.enemyTurn = !ended(next) && !next.normal && !next.extra;
  return next;
}
export function combatPreviewContext(s: State) {
  const over = ended(s);
  const command = s.selected && actions[s.selected];
  const showTargets = !over && !s.enemyTurn && !!command?.requiresTarget;
  const pending = showTargets && !(s.hp[s.target] > 0);
  const title = command
    ? command.name + (showTargets && !pending ? ' · ' + parts[s.target] : '')
    : { main: '行动', skills: '技能', items: '物品' }[s.menu];
  const result = s.escaped ? '成功逃跑' : won(s) ? '战斗胜利' : '战斗失败';
  // Each round has two player slots and one dragon slot in this preview.
  const activeSlot = s.enemyTurn ? 2 : s.normal ? 0 : 1;
  const slotState = (slot: number) =>
    over || slot < activeSlot ? 'done' : slot === activeSlot ? 'active' : 'normal';
  const values = {
    round: s.round,
    current: Number(s.enemyTurn),
    normal: s.normal,
    extra: s.extra,
    loss: s.loss,
    grease: s.grease,
    flesh: Math.max(0, 100 - s.loss),
    playerActions: `普通 ${s.normal} · 额外 ${s.extra}`,
    timelineCursor: over ? 3 : activeSlot + 0.5,
    timelineNormal: slotState(0),
    timelineExtra: slotState(1),
    timelineEnemy: slotState(2),
    timelineNext: over ? 'done' : 'next',
    timelineNextRound: over ? '' : `R${s.round + 1}`,
    status: s.loss >= 100 ? '战斗不能' : s.guarding ? '防御中' : '正常',
    target: s.target,
    head: s.hp[0],
    body: s.hp[1],
    tail: s.hp[2],
    last: s.last,
    message: s.message,
    menu: s.menu,
    selected: s.selected ?? '',
    potionCost: '剩余 ' + s.potions,
    bottleCost: '剩余 ' + s.bottles,
    fireReady: Number(available(s, 'fire')),
    potionReady: Number(available(s, 'potion')),
    bottleReady: Number(available(s, 'bottle')),
    showTargets: Number(showTargets),
    locked: Number(over || s.enemyTurn),
    canConfirm: Number(over || s.enemyTurn || (!!command && !pending)),
    subject: over ? result : s.enemyTurn ? '巨龙行动' : title,
    detail: over
      ? '本次演示已结束。'
      : s.enemyTurn
        ? '巨龙准备反击。'
        : pending
          ? '请选择攻击目标。'
          : (command?.detail ?? '请选择' + title + '。'),
    confirm: over ? '重新开始' : s.enemyTurn ? '结算敌方行动' : '确认行动',
  };
  return Object.fromEntries(Object.entries(values).map(([key, val]) => ['combat.' + key, val]));
}
