import { reader, type ViewProps } from './fields.logic.ts';
export function controlView(view: ViewProps) {
  const { node, runtime } = view,
    p = node.props,
    read = reader(view);
  const minimum = Number(p.minimum),
    maximum = Math.max(minimum, Number(p.maximum));
  const action = String(read('action', p.action));
  return {
    edit: runtime.mode === 'edit',
    disabled: !p.interactable,
    initial: String(read('value', p.value ?? '')),
    minimum,
    maximum,
    step: Math.max(0.0001, Number(p.step)),
    vertical: !!p.vertical,
    target: String(p.scrollTarget ?? ''),
    options: String(p.options ?? '')
      .split(/\r?\n/)
      .filter(Boolean),
    valid: (v: string) => v !== '' && +v >= minimum && +v <= maximum,
    clamp: (v: string) => String(Math.max(minimum, Math.min(maximum, Number(v)))),
    actionFor: (v: string) => (p.password ? action : action.replaceAll('{value}', () => v)),
  };
}
