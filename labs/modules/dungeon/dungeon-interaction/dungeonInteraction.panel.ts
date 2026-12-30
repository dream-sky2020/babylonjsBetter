import { createLabField } from '@/labs/kit';
import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabStatus, createLabSwitch } from '@/labs/kit';

export function createDungeonInteractionPanel<T extends Record<string, boolean>>(context: LabContext, config: T & { enabled: boolean; 'debug-entities': boolean }, debugDefaults: T) {
  const panel = context.ui.addPanel('dungeon-interaction', '地牢交互');
  const enabled = createLabSwitch('启用统一交互', config.enabled);
  const debug = createLabSwitch('显示交互实体 Debug', config['debug-entities']); debug.input.dataset.interactionDebugToggle = '';
  const debugControls = [
    ['debug-color', '显示地块着色与轮廓'], ['debug-labels', '显示文字标签'],
    ['debug-name', '实体名称'], ['debug-trigger', '触发方式 / 按键'],
    ['debug-action', '交互类型'], ['debug-state', '启用与触发状态'],
    ['debug-direction', '方向条件与正面箭头'], ['debug-reasons', '面板显示当前方向判定原因'],
  ].map(([key, label]) => {
    const field = key as Extract<keyof typeof debugDefaults, string>;
    const toggle = createLabSwitch(label, config[field]); toggle.input.dataset.interactionDebugOption = field;
    return { field, label, ...toggle };
  });
  const labelFields = document.createElement('fieldset');
  const labelLegend = document.createElement('legend'); labelLegend.textContent = '标签显示内容';
  labelFields.append(labelLegend, ...debugControls.slice(2).map(control => control.row));
  const legend = document.createElement('small'); legend.textContent = '蓝：按键对话；橙：进入对话；紫：传送；灰：已禁用 / 本次已触发。格子轮廓表示挂载位置，窄条表示边；仅辅助显示。';
  const debugSummary = createLabStatus('交互实体 Debug 已关闭。'); debugSummary.dataset.interactionDebugSummary = '';
  debugSummary.style.whiteSpace = 'pre-line'; debugSummary.style.lineHeight = '1.55';
  return {
    debugSummary, panel, enabled, debug, debugControls,
    labelFields, legend,
  };
}

export function appendPlayerRules(content: HTMLElement, initial: unknown, apply: (rules: unknown) => void) {
  const playerRules = document.createElement('details');
  const playerRulesTitle = document.createElement('summary'); playerRulesTitle.textContent = '玩家角色 · 实体行动规则';
  const playerRulesInput = document.createElement('textarea'); playerRulesInput.rows = 7;
  playerRulesInput.value = JSON.stringify(initial, null, 2);
  const playerRulesStatus = createLabStatus('规则跟随玩家，可用顶部保存配置。');
  const applyPlayerRules = document.createElement('button'); applyPlayerRules.type = 'button'; applyPlayerRules.textContent = '应用玩家规则';
  applyPlayerRules.addEventListener('click', () => {
    try {
      const rules = JSON.parse(playerRulesInput.value);
      apply(rules);
      playerRulesStatus.textContent = '玩家行动规则已应用。';
      playerRulesStatus.dataset.error = 'false';
    } catch (error) {
      playerRulesStatus.textContent = error instanceof Error ? error.message : String(error);
      playerRulesStatus.dataset.error = 'true';
    }
  });
  playerRules.append(playerRulesTitle, createLabField('规则 JSON', playerRulesInput), applyPlayerRules, playerRulesStatus);
  content.append(playerRules);
}
