import type { LabContext } from '../../../kit/labKit.types.ts';
import { type DeformationRule } from '@/core/render-deformation/deformation.ts';
import { createLabField, createLabSwitch } from '@/labs/kit';

export function createDungeonVisualDeformationPanel(context: LabContext, captureRules: () => void) {
  const panel = context.ui.addPanel('dungeon-visual-deformation', '物体变形');
  const restoreOutsideOverhead = createLabSwitch('离开俯视视角时恢复物体原形', false);
  restoreOutsideOverhead.input.dataset.deformationRestoreOutsideOverhead = '';
  const status = document.createElement('p'); status.dataset.deformationStatus = '';
  const targets = document.createElement('details'); targets.className = 'lab-deformation-targets';
  const targetSummary = document.createElement('summary');
  const targetSearch = document.createElement('input'); targetSearch.type = 'search'; targetSearch.placeholder = '按名称、分组或状态筛选';
  const targetCount = document.createElement('small'); targetCount.className = 'lab-deformation-target-count';
  const targetList = document.createElement('div'); targetList.className = 'lab-deformation-target-list';
  targets.append(targetSummary, createLabField('筛选对象', targetSearch), targetCount, targetList);
  const select = (items: [string, string][]) => {
    const input = document.createElement('select'); items.forEach(([value, label]) => input.append(new Option(label, value))); return input;
  };
  const selection = select([['all', '全部已接入对象'], ['rules', '仅匹配分组 / 手选对象']]);
  const mode = select([['automatic', '按俯角补偿'], ['manual', '手动倾斜']]);
  const numbers = new Map<string, HTMLInputElement>();
  panel.content.append(createLabField('作用范围', selection), createLabField('变形方式', mode));
  for (const [key, label, min, max, step] of [
    ['strength', '默认强度（0 原形，1 完整补偿）', 0, 1, .05], ['referencePitchDeg', '参考俯角（当前角度来自统一俯视配置）', 0, 89.99, 1],
    ['heightScale', '高度倍率', .25, 4, .05], ['shear', '手动倾斜量', -4, 4, .05],
  ] as const) {
    const input = document.createElement('input'); input.type = 'number'; input.min = String(min); input.max = String(max); input.step = String(step);
    input.dataset.deformationField = key; numbers.set(key, input); panel.content.append(createLabField(label, input));
  }
  const rulesSection = document.createElement('section'); rulesSection.className = 'lab-deformation-rules';
  const rulesHeading = document.createElement('div'); rulesHeading.className = 'lab-deformation-rules-heading';
  const rulesTitle = document.createElement('strong'); rulesTitle.textContent = '匹配规则';
  const rulesCount = document.createElement('small');
  rulesHeading.append(rulesTitle, rulesCount);
  const rulesEmpty = document.createElement('p'); rulesEmpty.className = 'lab-deformation-empty';
  rulesEmpty.textContent = '当前没有规则。选择“全部已接入对象”时无需添加规则。';
  const rulesBox = document.createElement('div'); rulesBox.className = 'lab-deformation-rule-list';
  const ruleInputs: { root: HTMLDetailsElement; selector: HTMLSelectElement; value: HTMLInputElement; strength: HTMLInputElement; ordinal: HTMLElement; title: HTMLElement; amount: HTMLElement }[] = [];
  const selectorLabels: Record<DeformationRule['selector'], string> = { group: '分组', tag: '标签', kind: '类型', id: '对象 ID' };
  const refreshRuleSummaries = () => {
    rulesCount.textContent = `${ruleInputs.length} 条`;
    rulesEmpty.hidden = ruleInputs.length > 0;
    ruleInputs.forEach((entry, index) => {
      const label = selectorLabels[entry.selector.value as DeformationRule['selector']] ?? entry.selector.value;
      entry.ordinal.textContent = `#${index + 1}`;
      entry.title.textContent = `${label} · ${entry.value.value.trim() || '未填写匹配值'}`;
      entry.amount.textContent = `强度 ${entry.strength.value}`;
    });
  };
  const addRule = (rule: DeformationRule = { selector: 'group', value: '', strength: 1 }, open = false) => {
    const root = document.createElement('details'); root.className = 'lab-deformation-rule-entry'; root.open = open;
    const summary = document.createElement('summary');
    const ordinal = document.createElement('span'); ordinal.className = 'lab-deformation-rule-ordinal';
    const title = document.createElement('strong');
    const amount = document.createElement('span'); amount.className = 'lab-deformation-rule-amount';
    summary.append(ordinal, title, amount);
    const selector = select([['group', '分组'], ['tag', '标签'], ['kind', '类型'], ['id', '对象 ID']]); selector.value = rule.selector;
    const value = document.createElement('input'); value.value = rule.value; value.placeholder = '分组名 / 标签 / 稳定对象 ID';
    const strength = document.createElement('input'); strength.type = 'number'; strength.min = '0'; strength.max = '1'; strength.step = '.05'; strength.value = String(rule.strength);
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = '删除这条规则';
    const fields = document.createElement('div'); fields.className = 'lab-deformation-rule-fields';
    fields.append(createLabField('匹配方式', selector), createLabField('匹配值', value), createLabField('强度（0 排除，1 完整补偿）', strength), remove);
    const entry = { root, selector, value, strength, ordinal, title, amount }; ruleInputs.push(entry);
    remove.onclick = () => { ruleInputs.splice(ruleInputs.indexOf(entry), 1); root.remove(); refreshRuleSummaries(); captureRules(); };
    selector.addEventListener('change', refreshRuleSummaries);
    value.addEventListener('input', refreshRuleSummaries);
    strength.addEventListener('input', refreshRuleSummaries);
    root.append(summary, fields); rulesBox.append(root); refreshRuleSummaries();
    return root;
  };
  const add = document.createElement('button'); add.type = 'button'; add.textContent = '添加规则'; add.onclick = () => addRule(undefined, true);
  rulesSection.append(rulesHeading, rulesEmpty, rulesBox, add);
  const apply = document.createElement('button'); apply.textContent = '应用变形草稿';
  const reset = document.createElement('button'); reset.textContent = '恢复地图变形配置';
  panel.content.append(rulesSection, apply, reset, status, targets);
  return {
    ruleInputs, numbers, mode, restoreOutsideOverhead, selection,
    rulesBox, addRule, refreshRuleSummaries, targetSummary, targets,
    targetList, targetSearch, targetCount, status, apply,
    reset, panel,
  };
}
