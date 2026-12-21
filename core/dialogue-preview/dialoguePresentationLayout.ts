import type { DialoguePresentation } from '../dialogue-map/dialogueMap.types.ts';
import type { DialoguePlayback } from '../dialogue-runtime/DialogueSession.ts';

type DialogueLayout = { presetKey: string; fallbackPresetKey?: string };
type PortraitSlot = 'none' | 'left' | 'right';
type LayoutFamily = DialoguePresentation['kind'];

const presets = {
  bottom: { none: 'default_dialogue_ui', left: 'dialogue_test_ui', right: 'dialogue_portrait_right_ui' },
  top: { none: 'top_dialogue_ui', left: 'top_dialogue_portrait_left_ui', right: 'top_dialogue_portrait_right_ui' },
  centered: { none: 'centered_dialogue_ui', left: 'centered_dialogue_portrait_left_ui', right: 'centered_dialogue_portrait_right_ui' },
  'actor-bubble': { none: 'actor_bubble_dialogue_ui', left: 'actor_bubble_dialogue_portrait_left_ui', right: 'actor_bubble_dialogue_portrait_right_ui' },
} satisfies Record<LayoutFamily, Record<PortraitSlot, string>>;
const presetFamilies = new Map<string, LayoutFamily>();
for (const family of Object.keys(presets) as LayoutFamily[]) {
  for (const preset of Object.values(presets[family])) presetFamilies.set(preset, family);
}

export function resolveDialoguePresentationLayout(configured: string, playback: DialoguePlayback): DialogueLayout {
  const slot: PortraitSlot = playback.portrait ? playback.portrait.side ?? 'left' : 'none';
  const bottom = presets.bottom[slot];
  const configuredFamily = presetFamilies.get(configured);
  const base = configuredFamily && configured !== presets.bottom.none ? presets[configuredFamily][slot] : configured;
  switch (playback.presentation?.kind) {
    case 'bottom': return { presetKey: bottom };
    case 'top': return { presetKey: presets.top[slot] };
    case 'centered': return { presetKey: playback.choices.length ? bottom : presets.centered[slot] };
    case 'actor-bubble':
      return playback.choices.length ? { presetKey: bottom } : {
        presetKey: presets['actor-bubble'][slot],
        fallbackPresetKey: configuredFamily === 'actor-bubble' ? bottom : base,
      };
    default: return { presetKey: base };
  }
}
