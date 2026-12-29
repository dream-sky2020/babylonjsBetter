import { controlSetting } from '@/labs/kit';
import type { LabContext } from '@/labs/kit/labKit.types';

/** Save the switch with Lab config and recover pending edits on a tab refresh. */
export function bindOverlayVisibility(
  context: LabContext,
  id: string,
  label: string,
  input: HTMLInputElement,
  apply: () => void,
) {
  const settings = context.ui.registerSettings(id, [controlSetting('visible', label, input)], apply);
  const config = context.config;
  if (!config) {
    input.addEventListener('change', apply);
    return {
      dispose() {
        input.removeEventListener('change', apply);
        settings.dispose();
      },
    };
  }

  const key = 'lab:pending-visibility:' + config.labId + ':' + id;
  let initialized = false;
  function remember() {
    try {
      sessionStorage.setItem(key, String(input.checked));
    } catch { /* File-based settings still work when tab storage is disabled. */ }
  }
  input.addEventListener('change', remember);
  const unsubscribe = config.subscribe(change => {
    if (change !== 'status') return;
    // The host accepts its initial file baseline after all modules have started.
    if (!initialized) {
      initialized = true;
      let pending: string | null;
      try { pending = sessionStorage.getItem(key); } catch { return; }
      if (pending === 'true' || pending === 'false') {
        config.update(id, { visible: pending === 'true' });
      }
    } else if (!config.dirty) {
      try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
    }
  });
  return {
    dispose() {
      input.removeEventListener('change', remember);
      unsubscribe();
      settings.dispose();
    },
  };
}
