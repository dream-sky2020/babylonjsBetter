import { createLabStatus, createLabSwitch, type LabModule } from '@/labs/kit';
import { LAB_UI_RUNTIME, type LabUiOverlay } from '@/labs/modules/shared/ui-runtime/uiRuntime.service';
import { createTurnSession } from './turns';

export const combatUiLabModule: LabModule = {
  id: 'combat-ui',
  dependencies: ['ui-runtime'],
  setup(context) {
    const ui = context.services.get(LAB_UI_RUNTIME);
    const panel = context.ui.addPanel('combat-ui','战斗行动顺序');
    const enemyFirst = createLabSwitch('敌方先手（切换后重新开始）');
    const auto = createLabSwitch('自动推进');
    const status = createLabStatus('');
    panel.content.append(enemyFirst.row, auto.row, status);
    let session = createTurnSession();
    let layer: LabUiOverlay | undefined;
    let disposed = false;
    let timer: number | undefined;
    function refresh() {
      window.clearTimeout(timer);
      const data = session.bindings();
      status.textContent = '第 ' + data['turn.round'] + ' 回合 · ' + data['turn.message'];
      layer?.update({ ...data, 'turn.next': auto.input.checked ? '暂停推进' : '下一行动' });
      if (auto.input.checked && layer) timer = window.setTimeout(advance, 1400);
    }
    function advance() {
      session.advance();
      refresh();
    }
    function reset() {
      auto.input.checked = false;
      session = createTurnSession(enemyFirst.input.checked);
      refresh();
    }
    enemyFirst.input.addEventListener('change', reset);
    auto.input.addEventListener('change', refresh);
    return {
      async start() {
        const overlay = await ui.open({
          id: 'combat-ui', presetKey: 'combat_turns', inputMode: 'modal', context: session.bindings(),
          onAction(action) {
            if (action === 'turn:reset') reset();
            if (action !== 'turn:next') return;
            if (!auto.input.checked) return advance();
            auto.input.checked = false;
            refresh();
          },
        });
        if (disposed) return overlay.dispose();
        layer = overlay;
        refresh();
      },
      dispose() {
        disposed = true;
        window.clearTimeout(timer);
        enemyFirst.input.removeEventListener('change', reset);
        auto.input.removeEventListener('change', refresh);
        layer?.dispose();
        panel.root.remove();
      },
    };
  },
};
