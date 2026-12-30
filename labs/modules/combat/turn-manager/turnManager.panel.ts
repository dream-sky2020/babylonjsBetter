import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { createLabField, createLabSwitch } from '@/labs/kit';
import type { LabContext } from '../../../kit/labKit.types';
import type { TurnManagerSystem } from './turnManager.system';
import { TURN_MANAGER_MEMORY, TurnPhase, type TurnData } from './turnManager.memory.ts';
import { createTeamLists } from './teamLists';
import './teamFields.css';

export function mountTurnPanel(context: LabContext, system: TurnManagerSystem, onVisibility: (show: boolean) => void) {
  const { teams } = system;
  const panel = context.ui.addPanel(TURN_MANAGER_MEMORY.key, TURN_MANAGER_MEMORY.label, { category: 'modules' });
  const visible = createLabSwitch('显示回合 UI', true);
  const phase = document.createElement('select');
  for (const [key, label] of Object.entries(TurnPhase)) phase.add(new Option(label, key));
  const round = document.createElement('input');
  round.type = 'number';
  round.min = '1';
  round.step = '1';
  const currentTeam = document.createElement('select');
  const nextTeam = document.createElement('select');
  nextTeam.disabled = true;
  nextTeam.title = '根据当前队伍在行动顺序中的位置自动确定';
  const advance = document.createElement('button');
  advance.type = 'button';
  advance.textContent = '下一阶段';
  const phaseRow = document.createElement('div');
  phaseRow.className = 'turn-phase-row';
  phaseRow.append(createLabField('当前阶段', phase), advance);
  panel.content.append(phaseRow, createLabField('当前大回合数', round));

  const lists = createTeamLists(panel.content, system.replace);
  panel.content.append(createLabField('当前行动队伍', currentTeam), createLabField('下个行动队伍', nextTeam), visible.row);

  function fill(select: HTMLSelectElement, selected: string, placeholder: string) {
    select.replaceChildren(new Option(placeholder, ''));
    for (const team of teams()) {
      const option = new Option(team.名称 + ' · ' + team.id, team.id);
      select.add(option);
    }
    if (selected && !teams().some(team => team.id === selected)) {
      select.add(new Option('未找到 · ' + selected, selected));
    }
    select.value = selected;
  }

  function display(value: TurnData) {
    phase.value = value.phase;
    advance.disabled = !system.canAdvance();
    round.value = String(value.round);
    fill(currentTeam, value.currentTeam, '无');
    for (const option of Array.from(currentTeam.options)) {
      if (option.value && !value.turnOrder.includes(option.value)) {
        option.disabled = true;
        option.text += '（未加入行动顺序）';
      }
    }
    fill(nextTeam, value.nextTeam, '无');
    lists.render(value, teams());
  }
  const unsubscribe = system.subscribe(display);
  const events = new AbortController();
  const options = { signal: events.signal };
  advance.addEventListener('click', system.nextPhase, options);
  phase.addEventListener('change', () => system.setPhase(phase.value as TurnPhase), options);
  round.addEventListener('change', () => system.setRound(round.valueAsNumber), options);
  currentTeam.addEventListener('change', () => system.selectTeam(currentTeam.value), options);
  const visibility = bindOverlayVisibility(context, 'turn-manager', '显示回合 UI', visible.input,
    () => onVisibility(visible.input.checked));
  return () => {
    visibility.dispose();
    lists.dispose();
    events.abort();
    unsubscribe();
    panel.root.remove();
  };
}
