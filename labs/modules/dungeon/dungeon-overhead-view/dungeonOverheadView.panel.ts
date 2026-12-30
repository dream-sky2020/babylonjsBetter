import type { LabContext } from '../../../kit/labKit.types.ts';
import { type DungeonOverheadViewConfig } from '@/core/dungeon-view/dungeonOverheadView.ts';
import { createLabSwitch } from '@/labs/kit';

export function createDungeonOverheadViewPanel(context: LabContext) {
  const panel = context.ui.addPanel('dungeon-overhead-view', '俯视显示');
  const toggle = createLabSwitch('启用俯视显示协调', true);
  const restoreDisplayInFirstPerson = createLabSwitch('切到第一人称时恢复格子与玩家显示原比例', false);
  const transitionSection = document.createElement('section'); transitionSection.className = 'lab-overhead-transition-settings';
  const transitionTitle = document.createElement('strong'); transitionTitle.textContent = '切换视角后的显示';
  const transitionControls = document.createElement('div'); transitionControls.className = 'lab-overhead-transition-controls';
  const transitionHint = document.createElement('small'); transitionHint.textContent = '接入显示变形模块后，有效俯视配置会自动启用变形；下方“应用测试草稿”会同时应用这里的切换设置。强度与规则仍在批量控制面板。';
  transitionSection.append(transitionTitle, restoreDisplayInFirstPerson.row, transitionControls, transitionHint);
  const status = document.createElement('p');
  status.dataset.overheadStatus = '';
  const help = document.createElement('p');
  help.textContent = '读取地图级俯视显示实体。没有配置时保持原布局；应用草稿可临时测试，通过 Lab Snapshot 保存。自动补偿仅支持正交与水平朝向 0° / ±180°。';
  panel.content.append(toggle.row, transitionSection, help);
  type EditableField = Exclude<keyof DungeonOverheadViewConfig, 'restoreDisplayInFirstPerson'>;
  const fields = new Map<EditableField, HTMLInputElement | HTMLSelectElement>();
  const labels: Record<EditableField, string> = {
    pitchDeg: '俯视角（与地面夹角，15–89.99°）', yawDeg: '水平朝向（°）', projection: '投影',
    orthographicSize: '正交垂直可见半范围', proportion: '格子显示比例', screenAspect: '目标屏幕高 / 宽', scaleX: '手动 X 倍率', scaleZ: '手动 Z 倍率',
  };
  for (const key of Object.keys(labels) as EditableField[]) {
    const row = document.createElement('label'); row.className = 'lab-field'; row.textContent = labels[key];
    let input: HTMLInputElement | HTMLSelectElement;
    if (key === 'projection' || key === 'proportion') {
      input = document.createElement('select');
      const options = key === 'projection' ? [['orthographic', '正交'], ['perspective', '透视']]
        : [['original', '原比例'], ['compensate', '按角度补偿'], ['manual', '手动比例']];
      for (const [value, label] of options) input.append(new Option(label, value));
    } else { input = document.createElement('input'); input.type = 'number'; input.step = 'any'; }
    input.dataset.overheadField = key; fields.set(key, input); row.append(input); panel.content.append(row);
  }
  const apply = document.createElement('button'); apply.textContent = '应用测试草稿';
  const reset = document.createElement('button'); reset.textContent = '恢复地图配置（无配置则原布局）';
  panel.content.append(apply, reset, status);
  return {
    status, fields, restoreDisplayInFirstPerson, toggle, transitionControls,
    apply, reset, labels, panel,
  };
}
