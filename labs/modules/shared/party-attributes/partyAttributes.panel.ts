import type { LabContext } from '../../../kit/labKit.types.ts';
import { createLabSwitch } from '@/labs/kit';
import { bindOverlayVisibility } from '../ui-runtime/bindOverlayVisibility';

export function mountPartyAttributesPanel(context: LabContext, syncVisibility: (visible: boolean) => void) {
  const panel = context.ui.addPanel('party-attributes', '玩家队伍属性', { category: 'modules' });
  const visible = createLabSwitch('显示角色属性 UI', false);
  panel.content.append(visible.row);
  const visibility = bindOverlayVisibility(
    context,
    'party-attributes',
    '显示角色属性 UI',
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
