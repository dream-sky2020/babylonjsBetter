import { UIPreviewScript, Action, Property } from '../../../../core/ui-script/index.ts';
import type PartyAttributes from './PartyAttributes.ts';

export default class PartyPreview extends UIPreviewScript<PartyAttributes> {
  @Property({ label: '初始人数', min: 0, max: 3 }) count = 3;
  onPrepare() {
    this.restore();
  }
  @Action({ label: '恢复队伍' })
  restore() {
    this.provideInputs({
      roster: ['艾莉西亚', '雷恩', '米娅']
        .slice(0, this.count)
        .map((name, i) => ({ id: 'actor' + i, name, equipmentSlots: [] })),
      definitions: {
        groups: {
          base: { name: '基础', section: 'general', order: 1 },
          battle: { name: '战斗', section: 'combat', order: 1 },
        },
        attributes: {
          hp: { name: '生命值', group: 'base', visible: true, order: 1, showWhenZero: true },
          speed: { name: '速度', group: 'base', visible: true, order: 2, showWhenZero: true },
          attack: { name: '攻击力', group: 'battle', visible: true, order: 1, showWhenZero: true },
          defense: { name: '防御力', group: 'battle', visible: true, order: 2, showWhenZero: true },
        },
      },
      getAttributes: (id: string) => {
        const i = Number(id.slice(-1));
        return { hp: 320 + i * 70, speed: 32 - i * 4, attack: 86 + i * 14, defense: 44 + i * 7 };
      },
    });
  }
  @Action({ label: '清空队伍' }) empty() {
    this.target.roster = [];
  }
  @Action({ label: '下一角色' }) next() {
    const { roster, selectedId } = this.target;
    if (roster.length)
      this.target.selectCharacter(roster[(roster.findIndex((c) => c.id === selectedId) + 1) % roster.length].id);
  }
  @Action({ label: '切换页签' }) toggle() {
    this.target.switchPage(this.target.page === 'general' ? 'combat' : 'general');
  }
}
