import type { LabContext } from '@/labs/kit/labKit.types';
import type { mountTimeline } from './skillEffect.timeline';

export function mountEffectKeys(context: LabContext, panel: HTMLElement, timeline: ReturnType<typeof mountTimeline>) {
  const field = (name: string) => panel.querySelector<HTMLInputElement>('[data-fx="' + name + '"]')!;
  const toggle = field('keys');
  const buttons: Record<string, string> = {
    Space: 'runFrame', BracketLeft: 'setFrom', BracketRight: 'setTo', KeyL: 'range',
  };
  const consumer = context.keyboard.register({
    id: 'skill-effect-debug', label: '特效调试', enabled: false, priority: 800,
    keys: [...Object.keys(buttons), 'KeyR', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Delete', 'Escape'],
    intercept: true, preventDefault: true, allowWhenEditing: false,
    onKeyDown(event) {
      const { code, shiftKey, repeat } = event;
      if (panel.hidden || !toggle.checked || event.ctrlKey || event.altKey || event.metaKey) return 'ignored';
      if (code === 'Escape') {
        toggle.checked = false;
        consumer.setEnabled(false);
        if (field('pick').checked) field('pick').click();
        return 'handled';
      }
      if (timeline.isExternal()) return 'ignored';
      if (code === 'ArrowLeft' || code === 'ArrowRight') timeline.jump((code === 'ArrowLeft' ? -1 : 1) * (shiftKey ? 10 : 1));
      else if (!repeat) {
        if (code === 'Home' || code === 'End') timeline.go(code === 'End');
        else if (code === 'Delete') timeline.last()?.stop();
        else if (code === 'KeyR') field(shiftKey ? 'exact' : 'replay').click();
        else field(buttons[code])?.click();
      }
      return 'handled';
    },
  });
  function sync() { consumer.setEnabled(toggle.checked && !panel.hidden); }
  toggle.onchange = () => { sync(); toggle.blur(); };
  return { sync, dispose: () => consumer.dispose() };
}
