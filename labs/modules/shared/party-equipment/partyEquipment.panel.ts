import type { LabContext } from '../../../kit/labKit.types.ts';
import { bindOverlayVisibility } from '@/labs/modules/shared/ui-runtime/bindOverlayVisibility';
import { createLabSwitch } from '@/labs/kit';

export function mountPartyEquipmentPanel(context: LabContext, syncVisibility: (visible: boolean) => void) {
  const panel = context.ui.addPanel('party-equipment', '玩家队伍装备', { category: 'modules' });
  const visible = createLabSwitch('显示角色装备 UI', false);
  panel.content.append(visible.row);
  const visibility = bindOverlayVisibility(
    context,
    'party-equipment',
    '显示角色装备 UI',
    visible.input,
    () => syncVisibility(visible.input.checked),
  );
  return {
    get visible() { return visible.input.checked; },
    dispose() {
      visibility.dispose();
      panel.root.remove();
    },
  };
}
