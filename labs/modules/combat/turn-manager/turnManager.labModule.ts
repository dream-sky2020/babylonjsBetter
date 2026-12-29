import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { PARTY_DATA_MEMORY } from '../../shared/party-data/partyData.memory.ts';
import { OTHER_PARTY_DATA_MEMORY } from '../other-party-data/otherPartyData.memory.ts';
import './teamFields.css';
import { advancePhase } from './turnFlow.ts';
import { createTeamLists } from './teamLists';
import { selectCurrentTeam, TURN_MANAGER_MEMORY, TurnPhase, type TurnData } from './turnManager.memory.ts';
import { createLabField, createLabSwitch, type LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '@/labs/modules/shared/ui-runtime/uiRuntime.service';

export const turnManagerLabModule: LabModule = {
  id: TURN_MANAGER_MEMORY.key,
  dependencies: ['ui-runtime', PARTY_DATA_MEMORY.key, OTHER_PARTY_DATA_MEMORY.key],
  setup(context) {
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel(TURN_MANAGER_MEMORY.key, TURN_MANAGER_MEMORY.label, { category: 'modules' });
    const visible = createLabSwitch('显示回合 UI', true);
    const phase = document.createElement('select');
    for (const [key, label] of Object.entries(TurnPhase)) phase.add(new Option(label, key));
    const round = document.createElement('input');
    round.type = 'number';
    round.min = '1';
    round.step = '1';
    const player = context.memory.acquire(PARTY_DATA_MEMORY);
    const others = context.memory.acquire(OTHER_PARTY_DATA_MEMORY);
    const teams = () => [player.current, ...others.current.队伍];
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

    const lists = createTeamLists(panel.content, next => display(data.replace(next)));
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

    let overlay: LabUiOverlay | undefined;
    function turnBindings(value: TurnData) {
      const roster = teams();
      const teamName = (id: string) => id ? roster.find(team => team.id === id)?.名称 || '未找到队伍' : '无';
      return {
        'turn.round': String(value.round).padStart(2, '0'),
        'turn.phase': TurnPhase[value.phase],
        'turn.currentTeamName': teamName(value.currentTeam),
        'turn.nextTeamName': teamName(value.nextTeam),
        'turn.pendingTeamNames': value.pendingTeams.map(teamName).join(' → ') || '无',
      };
    }

    function display(value: TurnData) {
      overlay?.update(turnBindings(value));
      phase.value = value.phase;
      advance.disabled = value.phase === 'Finished'
        || (value.phase === 'RoundEnd' && value.round === Number.MAX_SAFE_INTEGER);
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
    const { data, unregister } = TURN_MANAGER_MEMORY.register(context, display);
    const initialIds = teams().map(team => team.id);
    display(data.replace({ ...data.current, turnOrder: initialIds, pendingTeams: [...initialIds] }));
    let lastPlayer = player.current;
    let lastOthers = others.current;
    const unsubscribe = context.labState.subscribe(() => {
      if (lastPlayer === player.current && lastOthers === others.current) return;
      lastPlayer = player.current;
      lastOthers = others.current;
      display(data.current);
    });
    const events = new AbortController();
    const options = { signal: events.signal };
    advance.addEventListener('click', () => {
      const roster = new Set(teams().map(team => team.id));
      display(data.replace(advancePhase(data.current, roster)));
    }, options);
    phase.addEventListener('change', () => {
      display(data.replace({ ...data.current, phase: phase.value as TurnPhase }));
    }, options);
    round.addEventListener('change', () => {
      const n = round.valueAsNumber;
      if (Number.isSafeInteger(n) && n >= 1) data.replace({ ...data.current, round: n });
      display(data.current);
    }, options);
    currentTeam.addEventListener('change', () => {
      display(data.replace(selectCurrentTeam(data.current, currentTeam.value)));
    }, options);

    let disposed = false;
    function syncVisibility() {
      if (visible.input.checked) overlay?.show();
      else overlay?.hide();
    }
    const visibility = bindOverlayVisibility(context, 'turn-manager', '显示回合 UI', visible.input, syncVisibility);
    return {
      async start() {
        const layer = await ui.open({
          context: turnBindings(data.current),
          id: TURN_MANAGER_MEMORY.key, presetKey: 'combat_turn_manager', inputMode: 'passthrough',
        });
        if (disposed) return layer.dispose();
        overlay = layer;
        layer.update(turnBindings(data.current));
        if (!visible.input.checked) layer.hide();
      },
      dispose() {
        disposed = true;
        visibility.dispose();
        lists.dispose();
        events.abort();
        unsubscribe();
        unregister();
        overlay?.dispose();
        panel.root.remove();
      },
    };
  },
};
