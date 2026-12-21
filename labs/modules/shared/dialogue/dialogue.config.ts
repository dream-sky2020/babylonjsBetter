import type { LabConfig } from '@/labs/kit/config/LabConfig';
import type { UiDisplayMode } from '@/core/ui-document/uiDocument.presentation';

export type DialogueConfig = { preset: string; entry: string; 'ui-preset': string; 'display-mode': UiDisplayMode };
export const isDialogueDisplayMode = (value: unknown): value is UiDisplayMode => value === 'fit' || value === 'viewport';

export function registerDialogueConfig(config?: LabConfig): DialogueConfig {
  const defaults: DialogueConfig = { preset: 'dialogue_test', entry: 'greeting', 'ui-preset': 'default_dialogue_ui', 'display-mode': 'viewport' };
  const valid = (value: unknown) => typeof value === 'string' && !!value.trim() && value.length <= 256;
  return config ? config.register('dialogue', {
    preset: { defaultValue: defaults.preset, valid },
    entry: { defaultValue: defaults.entry, valid },
    'ui-preset': { defaultValue: defaults['ui-preset'], valid },
    'display-mode': { defaultValue: defaults['display-mode'], valid: isDialogueDisplayMode },
  }) as DialogueConfig : defaults;
}
