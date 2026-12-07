import type { InputHintRow } from '../../../../core/ui/inputHints.ts';
import type { LabActionDispatcher } from '../../../kit/actions/LabActionDispatcher.ts';
import type { LabKeyboardRouter } from '../../../kit/keyboard/LabKeyboardRouter.ts';

export function collectInputHintRows(
  keyboard: Pick<LabKeyboardRouter, 'getActionHints' | 'pressed'>,
  actions: Pick<LabActionDispatcher, 'getActions' | 'getLocks'>,
): InputHintRow[] {
  const registered = new Map(actions.getActions().map(action => [action.id, action]));
  const locks = actions.getLocks();
  const rows = new Map<string, InputHintRow>();
  for (const { actionId, label, keyLayout, keys } of keyboard.getActionHints()) {
    const action = registered.get(actionId);
    if (!action || locks.some(lock => !lock.allowActions.includes(actionId))) continue;
    const previous = rows.get(actionId);
    const merged = [...new Set([...(previous?.keys ?? []), ...keys])];
    rows.set(actionId, { id: actionId, label: previous?.label ?? label ?? action.label, device: 'keyboard',
      keys: merged, keyLayout: previous?.keyLayout ?? keyLayout, pressed: merged.filter(code => keyboard.pressed.has(code)) });
  }
  return [...rows.values()];
}
